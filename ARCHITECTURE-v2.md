# ASTITTVA MARKETING – Architecture v2: Three Independent, Connected Systems

Supersedes the modular-monolith sketch in `ARCHITECTURE.md` (v1) where they differ. v1's principles still hold.

Systems:
1. **Invoicing** – tax invoices, numbering, receipt import/OCR, PDF, audit, integrity
2. **Team** – employees, positions, divisions, reporting hierarchy, access
3. **Incentives** – policies, slabs, cycle runs, payouts

Goals, as stated by the owner:
- Each system can change without breaking the others.
- Everything an authorised user is meant to maintain is editable in the UI (with audit).
- Connected: a system can use another's data, but only through a defined contract.
- Existing MongoDB data is **not modified** by the build. Any index or schema change is proposed, reviewed, and applied separately.

---

## 1. Current state (verified in code)

| Item | Status |
|---|---|
| Incentives reads through `modules/invoicing/readModel.js` and `modules/team/readModel.js` | Done locally, commit `1b138ea`, not pushed |
| Cycle date logic is a pure function with unit tests | Done locally, same commit |
| Frontend UX polish (double-save guard, toast timer, reduced motion) | Done locally, commit `b8a88e6`, not pushed |
| Invoicing backend still uses the raw `invoices` collection in `invoiceController`, `importController`, and `counterService` | Not started |
| Team backend routes (`employees.js` ~1000 lines, `org.js` ~800 lines) hold logic in route files | Not started |
| Two login flows and two JWT secrets; both fall back to hardcoded values in source | Not started |
| `Team Management System/` and `astittva-invoice/` are stale copies | Not started |
| Frontend `App.jsx` holds all state; navigation is tab state | Not started |
| Many components use inline `style={{}}` | Not started |

Open decisions blocking parts of the work (owner must answer; defaults are given in §9):
1. Which duplicate folder is deployed? (Default: root `backend/` and root `src/` are the source of truth.)
2. Who logs in, and with which roles? (Default: three roles: `ADMIN`, `MANAGER`, `STAFF`.)
3. Are incentive cycles lockable after close? (Default: yes, a closed run is immutable; reopening needs ADMIN.)
4. Is "everything editable" meant for all fields, or only for settings, policies, and master data? (Default: all master data and settings are editable; issued invoices are editable only through a logged amendment, never silently.)

---

## 2. Principles for independence

1. **A module owns its data.** Only the module's own repository writes to its collections.
2. **Modules talk through contracts, never through each other's internals.** A contract is either a *read port* (synchronous function call) or an *event* (asynchronous, published after commit). Nothing else.
3. **Contracts are versioned.** Every port and event has a `version` field. Old versions keep working until all consumers are moved.
4. **Failure isolation.** Invoice creation must succeed even if incentives is down or slow. Incentives reacts to events; it never blocks the invoicing write.
5. **Each module has its own routes, service, domain, tests, and UI feature folder.** A change inside one folder should not require edits in another.
6. **Pure domain code.** Totals, GST, slabs, cycles, numbering, and hierarchy rules are plain functions with unit tests and no I/O.
7. **Editability is generic but audited.** One shared pattern for every editable record: schema-validated form, optimistic concurrency, audit entry, soft delete.

---

## 3. Target backend layout

```
backend/
  src/
    app.js                      build Express app (no listen) – testable
    server.js                   env, DB connect, listen
    config/env.js               validated config; throws on missing secrets
    config/db.js                one connection; opens repositories
    platform/                   cross-cutting, no business logic
      auth/                     single auth: login, token, requireAuth, requirePermission
      audit/                    audit writer used by all modules
      events/                   event bus (in-process now), outbox writer, event types + versions
      http/                     envelope, validation middleware, error mapper, pagination
      editing/                  generic edit pipeline (see §6)
      money.js                  integer-paise helpers, GST split
      dates.js                  IST helpers, financial-year cycles
    modules/
      invoicing/
        index.js                public surface: the ONLY file other modules may import
        routes.js
        service.js              use cases
        domain/                 totals.js, numbering.js, gst.js (pure)
        repo.js                 only file that touches `invoices`, `counters`, `clients`
        schema.js               Mongoose schema mirroring current fields
        contracts/              readPort.js (listInvoices, getInvoice), events.js
        pdf/                    rendering, isolated from HTTP
        imports/                receipt upload + OCR (worker-ready)
        tests/
      team/
        index.js
        routes.js
        service.js
        domain/hierarchy.js     pure reporting-rule checks
        repo.js                 only file that touches `employees`, `positions`, `divisions`
        schema.js
        contracts/              readPort.js (listActiveEmployees, listDivisions), events.js
        tests/
      incentives/
        index.js
        routes.js
        service.js
        domain/calculate.js     slab/payout math (pure)
        domain/cycles.js        cycle date ranges (pure) – already exists
        repo.js                 only file that touches `incentive_policies`, `commission_runs`
        schema.js
        handlers/               event handlers, e.g. invoice.created → mark run stale
        contracts/              events.js (published events, if any)
        tests/
  tests/
    unit/                       pure domain + contract tests, no DB, run in CI
    integration/                module services against the TEST database only
  scripts/                      unchanged; never run against production without review
```

### Import rules (enforced by a lint rule or test)
- `modules/X/*` may import `platform/*`, its own files, and **`modules/Y/index.js` or `modules/Y/contracts/*`** for any other module Y.
- Nothing outside `modules/Y/` may import `modules/Y/repo.js`, `schema.js`, or `domain/*`.
- `routes.js` may only call `service.js`. No DB calls in routes.
- Modules must not `require()` each other's models or raw collections (the rule that incentives now follows).

---

## 4. Contracts between modules

### 4.1 Read ports (synchronous, for queries)

| Port | Owner | Used by | Returns |
|---|---|---|---|
| `invoicing.readPort.listActiveInvoices({ from, to })` | invoicing | incentives | DTO list: `id, invoiceNumber, displayInvoiceNumber, invoiceDate, teamEmployeeId, teamEmployeeName, clientName, projectName, taxableAmount` |
| `invoicing.readPort.getInvoice(id)` | invoicing | incentives (audit trail) | single DTO |
| `team.readPort.listActiveEmployees()` | team | incentives, invoicing (employee picker) | `employeeId, name, designation, division, branch, annualCTC, status, reportingTo` |
| `team.readPort.getEmployee(employeeId)` | team | invoicing (snapshot on create) | single DTO |
| `team.readPort.listDivisions()` | team | incentives, team UI | `id, divisionName` |

Rules:
- DTOs are the contract. Internal fields (Mongoose internals, raw document shape) never leave the module.
- A DTO change is additive only within a version. Removing or renaming a field requires a new version.

### 4.2 Events (asynchronous, published after the write commits)

| Event (version) | Published by | Consumed by | Payload |
|---|---|---|---|
| `invoice.created.v1` | invoicing | incentives | `invoiceId, invoiceDate, teamEmployeeId, taxableAmount` |
| `invoice.trashed.v1` | invoicing | incentives | `invoiceId, invoiceDate, teamEmployeeId` |
| `invoice.restored.v1` | invoicing | incentives | same as trashed |
| `invoice.amended.v1` | invoicing | incentives | `invoiceId, before, after` (changed fields only) |
| `employee.updated.v1` | team | incentives, invoicing | `employeeId, changedFields` |
| `employee.deactivated.v1` | team | invoicing | `employeeId` |
| `policy.published.v1` | incentives | (none yet) | `policyId, version` |

Delivery:
- **Phase A (now):** in-process bus. Events are published after the DB write returns. Handlers are idempotent (keyed by event ID).
- **Phase B:** **transactional outbox.** The event row is written in the same transaction as the business write. A worker delivers it and marks it done. This is what makes "invoicing never waits for incentives" true even under failure.
- Each event carries `eventId`, `occurredAt`, `version`. Handlers store processed IDs to skip duplicates.

### 4.3 What incentives does with events
- `invoice.*` and `employee.updated` **mark the affected cycle run as `STALE`**. They do not recalculate synchronously.
- Users see a "Stale – recalculate" badge and press a button (or an admin schedules it). This keeps invoice saves fast and makes payouts reproducible.
- A closed run is never marked stale. It is immutable (see §9, default for question 3).

---

## 5. Data ownership

| Module | Collections | Notes |
|---|---|---|
| Identity (in `platform/auth`) | `users` | One record per person. `employeeId` links to team when the person is staff. |
| Invoicing | `invoices`, `counters`, `clients`, `invoice_imports`, `company_settings`, `audit_logs` | Snapshot of employee name and ID on create. Numbering stays on the existing atomic counter. |
| Team | `employees`, `positions`, `divisions` | Parent references for hierarchy, validated by `hierarchy.js`. |
| Incentives | `incentive_policies`, `commission_runs` (new) | A run stores its inputs (invoice IDs, policy version, cycle key) and outputs. |

Identifiers:
- Employees: immutable `employeeId`. Never matched by name in code going forward.
- Invoices: keep `invoiceNumber` as the human key; keep the Mongo `_id` for references.
- Runs: `runId`, plus `cycleKey = "{year}-{cycle}"`.

### Invoice ↔ employee link
- New invoices store `teamEmployeeId` (required when an employee is attributed).
- Legacy invoices that only have `teamEmployeeName` are **not rewritten**. A read-only report lists them with the best-match suggestion. A user with the right role assigns them through the normal amend flow, which writes an audit entry.

### Proposed indexes (propose only; review before applying; additive and reversible)
- `invoices`: `{ status: 1, invoiceDate: 1 }`, `{ teamEmployeeId: 1, invoiceDate: 1 }`, unique `{ invoiceNumber: 1 }` if not enforced today.
- `employees`: unique `{ employeeId: 1 }`, `{ reportingTo: 1 }`.
- `commission_runs`: `{ cycleKey: 1, status: 1 }`.
- `audit_logs`: `{ entityType: 1, entityId: 1, at: -1 }`.

---

## 6. Editability (the "everything editable" pattern)

Every editable record type follows the same pipeline in `platform/editing/`:

1. **Schema.** Each record type declares its editable fields, validation, and which fields are immutable (e.g., `invoiceNumber` after issue, `employeeId` always).
2. **Read.** `GET /api/v1/{module}/{resource}/:id` returns the record with `version` (an integer incremented on each save).
3. **Edit.** `PATCH /api/v1/{module}/{resource}/:id` with `{ version, changes }`. The server:
   - rejects if `version` does not match (409 Conflict, with the current record) – no silent overwrites;
   - validates changed fields against the schema;
   - writes the change and increments `version`;
   - writes an audit entry `{ actor, entityType, entityId, before, after, at }`;
   - publishes the matching `*.updated` event.
4. **Delete.** Soft delete only (`status: 'trash'` or `deletedAt`), with restore. Hard delete stays admin-only and audited.
5. **Permissions.** Each resource has `read`, `edit`, `delete`, `restore` permissions. Roles grant them (see §9).

### Per-resource rules (defaults)

| Resource | Editable | Locked after issue/close |
|---|---|---|
| Invoice | customer, project, items, dates, bank snapshot | `invoiceNumber`, totals, issued snapshot. Changes after issue are **amendments**: new version kept, reason required, audit entry. |
| Employee | name, designation, division, branch, reporting line, status, CTC | `employeeId` always. CTC changes are audited and emit `employee.updated`. |
| Position, Division | name, description, parent | Deleting a position in use is refused. |
| Incentive policy | slabs, rates, text | A published policy version is immutable; edits create a new version. |
| Commission run | none (it is a snapshot) | Closed runs are immutable. Recalculate creates a new run. |
| Company settings | all fields | Changes audited. |

### Frontend pattern
- One `<EditableRecord schema={...} />` component renders the form from the schema, shows the version conflict dialog, and handles save/cancel.
- Inline edit for single fields is allowed where the schema marks it as safe.

---

## 7. Frontend layout

```
src/
  app/
    main.jsx
    App.jsx                    providers + router only
    routes.jsx                 URL routes, each feature lazy-loaded
    providers/                 AuthProvider, ToastProvider, QueryProvider
  shared/
    api/client.js              one fetch wrapper: auth, envelope, 409 handling
    ui/                        Button, Card, Field, Dialog (replaces window.confirm), Toast, EmptyState, Skeleton
    editing/EditableRecord.jsx schema-driven editor (see §6)
    styles/tokens.css          CSS variables (palette kept)
    styles/components.css
    money/                     formatINR, parseINR
  features/
    invoicing/   pages/ components/ api.js
    team/        pages/ components/ api.js
    incentives/  pages/ components/ api.js
```

Rules:
- Features import from `shared/` only. A feature never imports another feature's components. Cross-feature links go through the router (URLs).
- Each feature has its own API file. Only `shared/api/client.js` is common.
- Server state uses a query library (TanStack Query). No feature loads data inside `App.jsx`.
- Routes are URLs: `/invoices`, `/invoices/new`, `/invoices/:id`, `/team/directory`, `/team/hierarchy`, `/team/employees/:id`, `/incentives/policy`, `/incentives/runs`, `/incentives/runs/:id`.
- Inline styles move into classes; new code uses classes only.
- `window.confirm` and `alert` are replaced by `Dialog` and `Toast`.

---

## 8. API conventions

- Base: `/api/v1/{module}/...`. Old prefixes (`/api/team`, `/api/team-management`, `/api/invoices`, …) remain as aliases with a deprecation header until the frontend has moved.
- Envelope: `{ success: true, data, meta }` or `{ success: false, error: { code, message, details } }`.
- Lists: `?page&limit&sort&filter`, return `{ items, total, page, limit }`.
- Writes: `POST` create, `PATCH` edit with `version`, `POST …/trash`, `POST …/restore`, `DELETE` admin-only hard delete.
- Creates accept an `Idempotency-Key` header so a double-click cannot create two records.
- Validation at the edge with one schema per route. Errors return 400 with field paths.
- Auth on every route except login and health.

---

## 9. Roles and defaults (pending owner answers)

Default roles (change once question 2 is answered):

| Role | Invoicing | Team | Incentives |
|---|---|---|---|
| ADMIN | full, incl. hard delete and amendments | full | full, incl. close/reopen runs |
| MANAGER | create, edit drafts, amend with reason | read; edit own division | read; create runs |
| STAFF | create, read own | read own profile | read own payouts |

Defaults for the open questions:
- Question 1 (deployed folder): root `backend/` and `src/` are the source of truth. Other folders are archived after Phase 0.
- Question 3 (lock after close): closed runs are immutable; reopening is ADMIN-only and creates a new run.
- Question 4 (editable scope): all master data and settings editable; issued invoices editable only through amendment.

---

## 10. Security and configuration

- Secrets only from environment. `config/env.js` throws on startup if `JWT_SECRET` or `TEAM_JWT_SECRET` is missing. Remove the hardcoded fallbacks from `auth.js`, `middleware/auth.js`, and `team/index.js`.
- One token format with `sub`, `role`, `permissions`, `exp`.
- Login rate limit.
- Passwords stay bcrypt; no plaintext fallback in `authController` (remove the branch that compares `user.password` directly, after confirming no live users depend on it).
- Audit every edit, trash, restore, amendment, run creation, run close.
- Logs contain request ID and actor, never secrets or bank numbers.

---

## 11. Quality gates

| Gate | Tool | When |
|---|---|---|
| Pure domain tests | `node --test tests/unit` | every commit |
| Contract tests (DTO shapes, event payloads) | `node --test tests/unit/contracts` | every commit |
| Golden tests for payouts (fixed invoices + policy → fixed payouts) | `tests/unit/golden` | every commit touching `calculate.js` |
| Module integration tests against TEST database | `tests/integration` | before merge; never against production |
| Import-rule check (no cross-module internals) | small script or ESLint rule | every commit |
| Frontend build | `npx vite build` | every commit |
| Manual flows | create invoice, amend invoice, edit employee, run and close incentive cycle | before each release |

---

## 12. Migration plan (each phase independently shippable)

**Phase 0 – Hygiene (no behaviour change)**
- Pick source of truth; archive duplicate folders.
- Remove hardcoded secrets; add `config/env.js`.
- Add `node --test` unit runner and CI build.
- Push the two local commits (`b8a88e6`, `1b138ea`).

**Phase 1 – Ports and events, incentives first (partly done)**
- Done: incentives reads through read ports; cycle logic pure.
- Add: `invoice.*` events from invoicing (in-process bus); incentives marks runs stale.
- Add: contract tests for the two read ports and the events.

**Phase 2 – Invoicing module boundary**
- Move invoicing logic into `modules/invoicing/` with `index.js`, `repo.js`, `service.js`.
- Extract `domain/totals.js`, `numbering.js` from the current controller and calculation service; golden tests first, then refactor.
- Replace raw collection use in controllers with the repo.

**Phase 3 – Team module boundary**
- Move team routes into `service.js` + `repo.js`. Keep route paths.
- Publish `employee.updated`; invoicing snapshots employee data via `team.readPort.getEmployee`.

**Phase 4 – Auth consolidation**
- One login, one token, permission claims. Keep old endpoints as aliases.
- Remove hardcoded secrets and the plaintext password branch.

**Phase 5 – Editing pipeline**
- `platform/editing/` with versioning, audit, soft delete.
- Apply to employees, positions, divisions, policies, settings first (lowest risk), then invoices (amendment flow).

**Phase 6 – Frontend split**
- Router and query provider; migrate incentives → team → invoicing (largest, last).
- `EditableRecord` and `Dialog` in shared UI.
- Inline styles moved per feature.

**Phase 7 – Outbox and workers**
- Transactional outbox; worker for event delivery and OCR imports.
- Only when volume or failure isolation demands it.

Exit criteria for every phase: build passes; unit and contract tests pass; import-rule check passes; the four manual flows in §11 work on a test database.

---

## 12a. Build prompt (paste into a coding assistant)

```
You are working in the ASTITTVA MARKETING repo (https://github.com/Tushar1623/astittva-invoice-generator, branch main). Read ARCHITECTURE-v2.md first; this prompt implements it.

HARD RULES
- Never run any script that writes to MongoDB (anything in backend/scripts, `npm run migrate`, seed, or the existing integration tests) against a database that is not the TEST database. Never modify production data. Propose index or schema changes in a markdown file; do not apply them.
- Do not change calculation results. Before refactoring any calculation, add golden tests that capture the current output, and keep them passing.
- Do not change invoice numbering, PDF layout, or the bank/company data in src/data/companyDetails.js or backend/src/config/bankAccounts.js.
- Do not add dependencies without listing them in your final summary with the reason.
- One concern per commit. Every commit message ends with the Co-Authored-By and Claude-Session lines required by the environment.

START HERE (already done locally, verify still passing)
- Incentives reads through modules/invoicing/readModel.js and modules/team/readModel.js.
- cycleDateRange is pure in modules/incentives/domain/cycles.js with tests in backend/tests/unit/cycles.test.js.
- Frontend double-save guard and toast timer fix are in place.

WORK IN THIS ORDER, ONE PHASE PER PR
Phase 0 – Hygiene
  1. Read backend/src/middleware/auth.js, backend/src/team/auth.js, backend/src/team/index.js, backend/src/controllers/authController.js. Create backend/src/config/env.js that throws if JWT_SECRET or TEAM_JWT_SECRET is unset. Remove the hardcoded fallback strings. Update .env.example.
  2. Add a `test:unit` script running `node --test tests/unit`. Keep the existing `test` script unchanged.
  3. Write a short ARCHIVE.md listing what is stale in "Team Management System/" and "astittva-invoice/". Do not delete them yet.

Phase 1 – Events and contracts for incentives
  4. Create backend/src/platform/events/bus.js (in-process EventEmitter wrapper with publish(type, payload) returning a promise, and subscribe(type, handler)). Event payloads carry eventId, occurredAt, version.
  5. In invoiceController, after a successful create/update/trash/restore, publish invoice.created.v1 / invoice.amended.v1 / invoice.trashed.v1 / invoice.restored.v1. Publishing must not change the HTTP response and must not throw into the request (catch and log).
  6. In incentives, subscribe handlers that mark commission runs STALE for the affected cycle. Make handlers idempotent by eventId.
  7. Contract tests for the two read ports and each event payload shape under backend/tests/unit/contracts.

Phase 2 – Invoicing module boundary
  8. Create modules/invoicing/index.js exporting only the public surface: readPort functions and event types. Other modules must import only this file.
  9. Move Mongo access for invoices, counters, and clients into modules/invoicing/repo.js. Controllers call the service; the service calls the repo.
 10. Extract domain/totals.js and domain/numbering.js as pure functions. Add golden tests from the current behaviour first, then refactor.

Phase 3 – Team module boundary
 11. Move team route logic from backend/src/team/routes/*.js into service.js and repo.js. Keep every route path and response shape identical; add a contract test per route.
 12. Publish employee.updated.v1 on edits and deactivations. Invoicing snapshots employee name and ID through team.readPort.getEmployee on create.

Phase 4 – Auth consolidation
 13. One login endpoint and one token format. Keep the old endpoints as aliases that return the same token. Map existing roles to ADMIN / MANAGER / STAFF permissions. Do not remove the plaintext password branch until the owner confirms no live users depend on it (leave a TODO and report it).

Phase 5 – Editing pipeline
 14. Create platform/editing with: schema-declared editable fields, version field, PATCH with version check (409 on mismatch), audit writes, soft delete and restore. Apply first to positions, divisions, employees, settings. Invoice amendments come last and need a reason field.

Phase 6 – Frontend
 15. Add react-router and TanStack Query. Create shared/api/client.js, shared/ui/Dialog.jsx (replaces window.confirm, alert in TrashModal, SettingsModal, ImportReceiptsModal, InvoiceHistory, IncentivePolicyView), and shared/editing/EditableRecord.jsx.
 16. Move each feature to src/features/{invoicing,team,incentives} with its own api.js. Migrate incentives first, then team, then invoicing. Keep the URL routes listed in ARCHITECTURE-v2.md §7.
 17. Convert inline style objects in each migrated feature to CSS classes. Visual result must be unchanged on desktop at 1280px.

VERIFICATION AFTER EVERY PHASE
- `cd backend && npm run test:unit` passes.
- `cd backend && node -e "require('./src/server')"` loads without connecting (or the startup check fails only for missing env, which you must report).
- `npx vite build` at the repo root passes.
- Run the import-rule check (script to be created in Phase 0) and report any violations.
- Manual flow list in ARCHITECTURE-v2.md §11 is written in the PR description as "not yet run" unless you ran it against a test database.

OUTPUT FOR EACH PHASE
1. Commit list with messages.
2. Files changed, grouped by module.
3. Test results (paste the summary lines).
4. Risks, and anything you could not verify because no test database was available.
5. Any question that needs the owner (roles, plaintext password branch, editable scope). Stop and ask rather than guessing for these.

STOP CONDITIONS
- If a change would alter calculation output, stop and report the difference.
- If a change would alter an API response shape used by the frontend, stop and report it, unless the frontend change is in the same PR.
- If you need production data to verify something, stop and say so.
```

---

## 13. Appendix: current file → target location

| Current | Target |
|---|---|
| `backend/src/controllers/invoiceController.js` | `modules/invoicing/service.js` + `repo.js` |
| `backend/src/controllers/importController.js`, `services/ocrService.js` | `modules/invoicing/imports/` |
| `backend/src/services/counterService.js` | `modules/invoicing/repo.js` (numbering uses `domain/numbering.js`) |
| `backend/src/services/calculationService.js` | `modules/invoicing/domain/totals.js` |
| `backend/src/services/integrityService.js`, `signingSecrets.js` | `platform/integrity/` |
| `backend/src/services/auditService.js` | `platform/audit/` |
| `backend/src/routes/incentiveRoutes.js` | `modules/incentives/routes.js` + `service.js` + `domain/calculate.js` |
| `backend/src/team/routes/*.js` | `modules/team/routes.js` + `service.js` + `repo.js` |
| `backend/src/team/hierarchyRules.js` | `modules/team/domain/hierarchy.js` |
| `backend/src/team/auth.js`, `middleware/auth.js`, `controllers/authController.js` | `platform/auth/` (one) |
| `src/App.jsx` state | `app/providers/` + feature data hooks |
| `src/services/api.js`, `src/pages/team/api.js` | `shared/api/client.js` + `features/*/api.js` |
