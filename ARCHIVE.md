# Archived / Stale Duplicate Folders

Per `ARCHITECTURE-v2.md` (Phase 0 – Hygiene), the canonical source of truth for the ASTITTVA MARKETING application is:
- **Frontend:** root `src/` (built via root `package.json` and `vite.config.js`)
- **Backend:** root `backend/` (entry `backend/src/server.js`)

The following two folders are **stale pre-merge copies** and are scheduled for removal once Phase 0 verification is complete:

1. **`astittva-invoice/`**
   - Stale copy of the earlier standalone invoice generator frontend and backend.
   - Missing recent UX improvements (in-app `ConfirmDialog`, consolidated toast, inline form validation, lazy-loading, responsive mobile polish) and unified backend mounts.

2. **`Team Management System/`**
   - Stale copy of the earlier standalone Team Management frontend and backend (`port 5001`).
   - Team Management is now mounted directly inside the unified backend (`backend/src/team/`) and rendered inside the unified frontend (`src/components/team/`, `src/pages/team/`).

> **Note:** Do not make new edits inside `astittva-invoice/` or `Team Management System/`. All active development happens in root `src/` and root `backend/`.
