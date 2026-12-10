const express = require('express');
const mongoose = require('mongoose');
const {
  Employee,
  Position,
  Branch,
  Division,
  EmployeeHistory,
  PositionHistory,
  SalaryHistory,
  ReportingHistory,
  ActivityLog,
  DESIGNATION_ENUM,
} = require('../models');
const { requireAuth, allow } = require('../auth');
const { nextEmployeeId, nextPositionId, DESIGNATION_LEVELS } = require('../ids');
const { validateReportingRule, calculateAnnualCTC } = require('../hierarchyRules');
const { evaluateReportingChange } = require('../../modules/team/reporting');

const router = express.Router();

function canViewSalary(user) {
  return user.role === 'ADMIN' || Boolean(user.canViewSalary);
}

function sanitizeEmployee(emp, user) {
  const obj = emp && typeof emp.toObject === 'function' ? emp.toObject() : { ...emp };
  if (!canViewSalary(user)) {
    delete obj.monthlySalary;
    delete obj.annualCTC;
    delete obj.salaryEffectiveDate;
    delete obj.salaryStatus;
  }
  return obj;
}

function branchScope(user, requestedBranchId) {
  if (user.role === 'ADMIN') {
    return requestedBranchId ? { branch: requestedBranchId } : {};
  }
  if (user.role === 'GENERAL_MANAGER' && user.employee) {
    return { $or: [{ generalManager: user.employee }, { _id: user.employee }] };
  }
  if (['MANAGER', 'DEPUTY_MANAGER'].includes(user.role) && user.division) {
    return { division: user.division };
  }
  return { branch: user.branch?._id || null };
}

function canAccessBranch(user, branchId) {
  if (user.role === 'ADMIN') return true;
  if (user.role === 'GENERAL_MANAGER' && !user.branch) return true;
  return Boolean(user.branch?._id && String(user.branch._id) === String(branchId));
}

async function wouldCreateCycle(employeeId, newManagerId, session) {
  if (!newManagerId) return false;
  if (String(employeeId) === String(newManagerId)) return true;

  const visited = new Set([String(employeeId)]);
  let currentId = newManagerId;

  while (currentId) {
    const key = String(currentId);
    if (visited.has(key)) return true;
    visited.add(key);
    const mgr = await Employee.findById(currentId).select('reportingTo').session(session || null);
    currentId = mgr?.reportingTo || null;
  }
  return false;
}

async function syncPositionVacancy(positionId, session) {
  if (!positionId) return;
  const pos = await Position.findById(positionId).session(session || null);
  if (!pos || pos.status === 'INACTIVE') return;

  const activeAssignees = await Employee.find({
    position: pos._id,
    status: { $in: ['ACTIVE', 'ON_LEAVE'] },
  })
    .select('_id')
    .session(session || null);

  pos.assignedEmployee = activeAssignees[0]?._id || null;
  pos.filledHeadcount = activeAssignees.length;
  pos.status = activeAssignees.length >= (pos.approvedHeadcount || 1) ? 'FILLED' : 'VACANT';
  await pos.save({ session: session || undefined });
}

async function runWithOptionalTx(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    // Fallback if MongoDB instance is standalone without replica set
    if (err.codeName === 'IllegalOperation' || /Transaction numbers are only allowed/i.test(err.message)) {
      return work(null);
    }
    throw err;
  } finally {
    session.endSession();
  }
}

// GET /employees — Directory with search, filters, sorting, pagination
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const {
      branchId,
      generalManagerId,
      divisionId,
      designation,
      departmentId,
      status,
      joinedFrom,
      joinedTo,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      page = 1,
      limit = 20,
    } = req.query;

    const filter = branchScope(req.user, branchId);

    // Non-managers can only view themselves or their branch depending on role
    if (['SALES_EXECUTIVE', 'TELECALLER'].includes(req.user.role) && req.user.employee) {
      filter._id = req.user.employee;
    }

    if (generalManagerId) filter.generalManager = generalManagerId;
    if (divisionId) filter.division = divisionId;
    if (designation) filter.designation = designation;
    if (departmentId) filter.department = departmentId;
    if (status) filter.status = status;

    if (joinedFrom || joinedTo) {
      filter.dateOfJoining = {};
      if (joinedFrom) filter.dateOfJoining.$gte = new Date(joinedFrom);
      if (joinedTo) filter.dateOfJoining.$lte = new Date(joinedTo);
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { employeeId: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { mobile: { $regex: q, $options: 'i' } },
        { designation: { $regex: q.replace(/\s+/g, '_'), $options: 'i' } },
      ];
    }

    const allowedSort = ['createdAt', 'name', 'employeeId', 'dateOfJoining', 'designation', 'status'];
    const sortField = allowedSort.includes(sortBy) ? sortBy : 'createdAt';
    const sort = { [sortField]: sortOrder === 'asc' ? 1 : -1 };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      Employee.find(filter)
        .populate('branch', 'name code')
        .populate('generalManager', 'name employeeId designation')
        .populate('division', 'divisionId divisionName divisionCode')
        .populate('department', 'name code')
        .populate('position', 'positionId positionName designation status')
        .populate('reportingTo', 'name employeeId designation')
        .sort(sort)
        .skip(skip)
        .limit(limitNum),
      Employee.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: items.map((item) => sanitizeEmployee(item, req.user)),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum) || 1,
      },
    });
  } catch (e) {
    next(e);
  }
});

// GET /employees/:id
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const emp = await Employee.findById(req.params.id)
      .populate('branch', 'name code address')
      .populate('generalManager', 'name employeeId designation')
      .populate('division', 'divisionId divisionName divisionCode')
      .populate('department', 'name code')
      .populate('position', 'positionId positionName designation approvedHeadcount status')
      .populate('reportingTo', 'name employeeId designation');

    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
    if (!canAccessBranch(req.user, emp.branch?._id || emp.branch)) {
      return res.status(403).json({ success: false, message: 'Access denied for this branch' });
    }
    if (
      ['SALES_EXECUTIVE', 'TELECALLER'].includes(req.user.role) &&
      req.user.employee &&
      String(req.user.employee) !== String(emp._id)
    ) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
  } catch (e) {
    next(e);
  }
});

// POST /employees — Add New Employee
router.post(
  '/',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER', 'MANAGER', 'DEPUTY_MANAGER'),
  async (req, res, next) => {
    try {
      const {
        name,
        email,
        mobile,
        dateOfJoining,
        gender,
        photo,
        address,
        branchId,
        generalManagerId,
        divisionId,
        departmentId,
        designation,
        positionId,
        autoCreatePosition,
        employmentType,
        status,
        reportingType = 'STANDARD',
        reportingTo,
        allowCrossDivision,
        monthlySalary,
        salaryEffectiveDate,
        salaryStatus,
        emergencyContact,
        previousExperience,
        notes,
        documentName,
      } = req.body;

      if (!name || !email || !mobile || !designation || !branchId) {
        return res.status(400).json({
          success: false,
          message: 'name, email, mobile, designation and branchId are required',
        });
      }
      if (!DESIGNATION_ENUM.includes(designation)) {
        return res.status(400).json({ success: false, message: 'Invalid designation' });
      }
      if (!canAccessBranch(req.user, branchId)) {
        return res.status(403).json({ success: false, message: 'Access denied for this branch' });
      }

      const branch = await Branch.findById(branchId);
      if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });

      // Validate division and reporting manager belong to the same division unless cross-division is explicitly allowed
      let resolvedGmId = generalManagerId || null;
      if (divisionId) {
        const div = await Division.findById(divisionId);
        if (!div) return res.status(404).json({ success: false, message: 'Division not found' });
        if (!resolvedGmId && div.generalManager) resolvedGmId = div.generalManager;
      }

      let resolvedReportingTo = reportingTo || null;
      if (reportingType === 'DIRECT_GM') {
        resolvedReportingTo = reportingTo || resolvedGmId;
      }

      if (resolvedReportingTo || reportingType === 'DIRECT_GM') {
        const mgr = resolvedReportingTo
          ? await Employee.findById(resolvedReportingTo).select('division designation')
          : null;
        if (resolvedReportingTo && !mgr) {
          return res.status(404).json({ success: false, message: 'Reporting manager not found' });
        }
        const check = validateReportingRule(designation, mgr, divisionId, allowCrossDivision, reportingType);
        if (!check.valid) return res.status(400).json({ success: false, message: check.message });
      }

      let safeMonthlySalary = 0;
      let safeAnnualCTC = 0;
      if (monthlySalary !== undefined && monthlySalary !== '') {
        if (req.user.role !== 'ADMIN') {
          return res.status(403).json({ success: false, message: 'Only Super Admin can set employee salary' });
        }
        safeMonthlySalary = Number(monthlySalary);
        safeAnnualCTC = calculateAnnualCTC(safeMonthlySalary);
      }

      const result = await runWithOptionalTx(async (session) => {
        let resolvedPositionId = positionId || null;

        if (resolvedPositionId) {
          const pos = await Position.findById(resolvedPositionId).session(session || null);
          if (!pos) throw Object.assign(new Error('Position not found'), { status: 404 });
          if (pos.status === 'INACTIVE') {
            throw Object.assign(new Error('Cannot assign to an inactive position'), { status: 400 });
          }
          const currentCount = await Employee.countDocuments({
            position: pos._id,
            status: { $in: ['ACTIVE', 'ON_LEAVE'] },
          }).session(session || null);
          if (currentCount >= (pos.approvedHeadcount || 1)) {
            throw Object.assign(new Error('Selected position has no vacant seats'), { status: 400 });
          }
        } else if (autoCreatePosition) {
          const [createdPos] = await Position.create(
            [
              {
                positionId: await nextPositionId(),
                positionName: designation.replace(/_/g, ' '),
                designation,
                branch: branchId,
                generalManager: resolvedGmId,
                division: divisionId || null,
                department: departmentId || null,
                reportingLevel: DESIGNATION_LEVELS[designation] || 1,
                approvedHeadcount: 1,
                status: 'VACANT',
              },
            ],
            { session: session || undefined }
          );
          resolvedPositionId = createdPos._id;
        }

        const empId = await nextEmployeeId();

        const [employee] = await Employee.create(
          [
            {
              employeeId: empId,
              name: String(name).trim(),
              email: String(email).trim().toLowerCase(),
              mobile: String(mobile).trim(),
              gender: gender || '',
              photo: photo || null,
              address: address || '',
              designation,
              branch: branchId,
              generalManager: resolvedGmId,
              division: divisionId || null,
              department: departmentId || null,
              position: resolvedPositionId,
              reportingType: reportingType === 'DIRECT_GM' ? 'DIRECT_GM' : 'STANDARD',
              reportingTo: resolvedReportingTo,
              monthlySalary: safeMonthlySalary,
              annualCTC: safeAnnualCTC,
              salaryEffectiveDate: salaryEffectiveDate ? new Date(salaryEffectiveDate) : new Date(),
              salaryStatus: salaryStatus === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
              dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : new Date(),
              employmentType: employmentType || 'FULL_TIME',
              status: status || 'ACTIVE',
              emergencyContact: emergencyContact || '',
              previousExperience: previousExperience || '',
              notes: notes || '',
              documentName: documentName || '',
            },
          ],
          { session: session || undefined }
        );

        if (resolvedPositionId) {
          await syncPositionVacancy(resolvedPositionId, session);
          await PositionHistory.create(
            [
              {
                position: resolvedPositionId,
                action: 'EMPLOYEE_ASSIGNED',
                after: { employeeId: employee.employeeId, employeeName: employee.name },
                changedBy: req.user._id,
                remarks: `Assigned ${employee.name} (${employee.employeeId}) on hire`,
              },
            ],
            { session: session || undefined }
          );
        }

        await EmployeeHistory.create(
          [
            {
              employee: employee._id,
              action: 'CREATED',
              after: {
                designation,
                branch: branchId,
                position: resolvedPositionId,
                reportingTo: reportingTo || null,
                status: employee.status,
              },
              effectiveAt: employee.dateOfJoining,
              reason: 'Initial onboarding',
              changedBy: req.user._id,
              branch: branchId,
            },
          ],
          { session: session || undefined }
        );

        await ActivityLog.create(
          [
            {
              actor: req.user._id,
              action: 'EMPLOYEE_CREATED',
              entityType: 'Employee',
              entityId: employee._id,
              details: { employeeId: employee.employeeId, name: employee.name, designation, branchId },
            },
          ],
          { session: session || undefined }
        );

        if (safeMonthlySalary > 0) {
          await SalaryHistory.create(
            [
              {
                employee: employee._id,
                previousMonthlySalary: 0,
                newMonthlySalary: safeMonthlySalary,
                previousAnnualCTC: 0,
                newAnnualCTC: safeAnnualCTC,
                effectiveDate: employee.salaryEffectiveDate,
                reason: 'Initial onboarding salary',
                updatedBy: req.user._id,
              },
            ],
            { session: session || undefined }
          );
        }

        return employee;
      });

      const populated = await Employee.findById(result._id)
        .populate('branch', 'name code')
        .populate('generalManager', 'name employeeId designation')
        .populate('division', 'divisionId divisionName divisionCode')
        .populate('department', 'name code')
        .populate('position', 'positionId positionName designation status')
        .populate('reportingTo', 'name employeeId designation');

      res.status(201).json({ success: true, data: sanitizeEmployee(populated, req.user) });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ success: false, message: e.message });
      next(e);
    }
  }
);

// PUT /employees/:id — Edit Employee details
router.put(
  '/:id',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const emp = await Employee.findById(req.params.id);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, emp.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied for this branch' });
      }

      const before = {
        name: emp.name,
        email: emp.email,
        mobile: emp.mobile,
        address: emp.address,
        employmentType: emp.employmentType,
        department: emp.department,
      };

      const editable = [
        'name',
        'email',
        'mobile',
        'gender',
        'photo',
        'address',
        'employmentType',
        'emergencyContact',
        'previousExperience',
        'notes',
        'documentName',
      ];
      for (const field of editable) {
        if (req.body[field] !== undefined) emp[field] = req.body[field];
      }
      if (req.body.departmentId !== undefined) emp.department = req.body.departmentId || null;
      if (req.body.dateOfJoining) emp.dateOfJoining = new Date(req.body.dateOfJoining);

      await emp.save();

      await EmployeeHistory.create({
        employee: emp._id,
        action: 'UPDATED',
        before,
        after: {
          name: emp.name,
          email: emp.email,
          mobile: emp.mobile,
          address: emp.address,
          employmentType: emp.employmentType,
          department: emp.department,
        },
        changedBy: req.user._id,
        branch: emp.branch,
        reason: 'Profile details updated',
      });

      const populated = await Employee.findById(emp._id)
        .populate('branch', 'name code')
        .populate('department', 'name code')
        .populate('position', 'positionId positionName designation status')
        .populate('reportingTo', 'name employeeId designation');

      res.json({ success: true, data: populated });
    } catch (e) {
      next(e);
    }
  }
);

// PATCH /employees/:id/status
router.patch(
  '/:id/status',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER'),
  async (req, res, next) => {
    try {
      const { status, reason } = req.body;
      const valid = ['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'RESIGNED', 'TERMINATED'];
      if (!valid.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid employment status' });
      }

      const emp = await Employee.findById(req.params.id);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, emp.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      const prevStatus = emp.status;
      const prevPosition = emp.position;

      await runWithOptionalTx(async (session) => {
        emp.status = status;
        if (['INACTIVE', 'RESIGNED', 'TERMINATED'].includes(status)) {
          emp.position = null;
        }
        await emp.save({ session: session || undefined });

        if (prevPosition && ['INACTIVE', 'RESIGNED', 'TERMINATED'].includes(status)) {
          await syncPositionVacancy(prevPosition, session);
        }

        await EmployeeHistory.create(
          [
            {
              employee: emp._id,
              action: 'STATUS_CHANGE',
              before: { status: prevStatus, position: prevPosition },
              after: { status, position: emp.position },
              reason: reason || `Status changed from ${prevStatus} to ${status}`,
              changedBy: req.user._id,
              branch: emp.branch,
            },
          ],
          { session: session || undefined }
        );
      });

      res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
    } catch (e) {
      next(e);
    }
  }
);

// GET /employees/:id/history
router.get('/:id/history', requireAuth, async (req, res, next) => {
  try {
    const emp = await Employee.findById(req.params.id);
    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
    if (!canAccessBranch(req.user, emp.branch)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const history = await EmployeeHistory.find({ employee: emp._id })
      .populate('changedBy', 'email role')
      .populate('branch', 'name code')
      .sort({ effectiveAt: -1, createdAt: -1 });

    res.json({ success: true, data: history });
  } catch (e) {
    next(e);
  }
});

// POST /employees/:id/promote
router.post(
  '/:id/promote',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER'),
  async (req, res, next) => {
    try {
      const { newDesignation, newPositionId, newReportingTo, effectiveDate, reason } = req.body;
      if (!DESIGNATION_ENUM.includes(newDesignation)) {
        return res.status(400).json({ success: false, message: 'Valid newDesignation required' });
      }

      const emp = await Employee.findById(req.params.id);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, emp.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      await runWithOptionalTx(async (session) => {
        if (newReportingTo && (await wouldCreateCycle(emp._id, newReportingTo, session))) {
          throw Object.assign(new Error('Circular reporting relationship is not allowed'), { status: 400 });
        }

        const before = {
          designation: emp.designation,
          position: emp.position,
          reportingTo: emp.reportingTo,
        };

        const oldPosId = emp.position;
        if (newPositionId) {
          const targetPos = await Position.findById(newPositionId).session(session || null);
          if (!targetPos || targetPos.status === 'INACTIVE') {
            throw Object.assign(new Error('Target position unavailable'), { status: 400 });
          }
          const activeCount = await Employee.countDocuments({
            position: targetPos._id,
            status: { $in: ['ACTIVE', 'ON_LEAVE'] },
            _id: { $ne: emp._id },
          }).session(session || null);
          if (activeCount >= (targetPos.approvedHeadcount || 1)) {
            throw Object.assign(new Error('Target position has no vacant seats'), { status: 400 });
          }
          emp.position = targetPos._id;
        }

        emp.designation = newDesignation;
        if (newReportingTo !== undefined) emp.reportingTo = newReportingTo || null;
        await emp.save({ session: session || undefined });

        if (oldPosId && String(oldPosId) !== String(emp.position)) {
          await syncPositionVacancy(oldPosId, session);
        }
        if (emp.position) {
          await syncPositionVacancy(emp.position, session);
        }

        await EmployeeHistory.create(
          [
            {
              employee: emp._id,
              action: 'PROMOTION',
              before,
              after: {
                designation: emp.designation,
                position: emp.position,
                reportingTo: emp.reportingTo,
              },
              effectiveAt: effectiveDate ? new Date(effectiveDate) : new Date(),
              effectiveFrom: (effectiveDate ? String(effectiveDate) : new Date().toISOString()).slice(0, 10),
              reason: reason || `Promoted to ${newDesignation}`,
              changedBy: req.user._id,
              branch: emp.branch,
            },
          ],
          { session: session || undefined }
        );

        await ActivityLog.create(
          [
            {
              actor: req.user._id,
              action: 'EMPLOYEE_PROMOTED',
              entityType: 'Employee',
              entityId: emp._id,
              details: { before, after: { designation: newDesignation, position: emp.position } },
            },
          ],
          { session: session || undefined }
        );
      });

      res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ success: false, message: e.message });
      next(e);
    }
  }
);

// POST /employees/:id/transfer — Transfer between branches
router.post(
  '/:id/transfer',
  requireAuth,
  allow('ADMIN'),
  async (req, res, next) => {
    try {
      const { newBranchId, newPositionId, newReportingTo, effectiveDate, reason } = req.body;
      if (!newBranchId) {
        return res.status(400).json({ success: false, message: 'newBranchId is required' });
      }

      const [emp, targetBranch] = await Promise.all([
        Employee.findById(req.params.id),
        Branch.findById(newBranchId),
      ]);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!targetBranch) return res.status(404).json({ success: false, message: 'Target branch not found' });

      await runWithOptionalTx(async (session) => {
        if (newReportingTo && (await wouldCreateCycle(emp._id, newReportingTo, session))) {
          throw Object.assign(new Error('Circular reporting relationship is not allowed'), { status: 400 });
        }

        const before = {
          branch: emp.branch,
          position: emp.position,
          reportingTo: emp.reportingTo,
        };
        const oldPosId = emp.position;

        emp.branch = newBranchId;
        emp.position = newPositionId || null;
        if (newReportingTo !== undefined) emp.reportingTo = newReportingTo || null;
        await emp.save({ session: session || undefined });

        if (oldPosId) await syncPositionVacancy(oldPosId, session);
        if (emp.position) await syncPositionVacancy(emp.position, session);

        await EmployeeHistory.create(
          [
            {
              employee: emp._id,
              action: 'TRANSFER',
              before,
              after: {
                branch: newBranchId,
                position: emp.position,
                reportingTo: emp.reportingTo,
              },
              effectiveAt: effectiveDate ? new Date(effectiveDate) : new Date(),
              reason: reason || `Transferred to ${targetBranch.name}`,
              changedBy: req.user._id,
              branch: newBranchId,
            },
          ],
          { session: session || undefined }
        );

        await ActivityLog.create(
          [
            {
              actor: req.user._id,
              action: 'EMPLOYEE_TRANSFERRED',
              entityType: 'Employee',
              entityId: emp._id,
              details: { fromBranch: before.branch, toBranch: newBranchId, reason },
            },
          ],
          { session: session || undefined }
        );
      });

      res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ success: false, message: e.message });
      next(e);
    }
  }
);

// POST /employees/:id/change-manager/preview — Validate & compute impact before save
router.post(
  '/:id/change-manager/preview',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const { newManagerId, reportingType, allowCrossDivision } = req.body || {};
      const emp = await Employee.findById(req.params.id).lean();
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, emp.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      const nextReportingType = reportingType || emp.reportingType || 'STANDARD';
      const resolvedManagerId =
        nextReportingType === 'DIRECT_GM' ? newManagerId || emp.generalManager : newManagerId || null;

      const allEmployees = await Employee.find({ status: 'ACTIVE' })
        .select('_id employeeId name designation division reportingTo status')
        .lean();

      const newManager = resolvedManagerId
        ? allEmployees.find((e) => String(e._id) === String(resolvedManagerId)) ||
          (await Employee.findById(resolvedManagerId).select('_id employeeId name designation division reportingTo status').lean())
        : null;

      if (resolvedManagerId && !newManager) {
        return res.status(404).json({ success: false, message: 'Reporting manager not found' });
      }

      const result = evaluateReportingChange({
        employee: emp,
        newManager,
        allEmployees,
        reportingType: nextReportingType,
        allowCrossDivision,
      });

      if (!result.valid) {
        return res.status(result.status || 400).json({ success: false, message: result.message });
      }

      res.json({ success: true, data: result.impact });
    } catch (e) {
      next(e);
    }
  }
);

// POST /employees/:id/change-manager — Supports STANDARD & DIRECT_GM
router.post(
  '/:id/change-manager',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const { newManagerId, reportingType, effectiveDate, reason } = req.body;
      const emp = await Employee.findById(req.params.id);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, emp.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      const nextReportingType = reportingType || emp.reportingType || 'STANDARD';
      const resolvedManagerId =
        nextReportingType === 'DIRECT_GM' ? newManagerId || emp.generalManager : newManagerId || null;

      if (resolvedManagerId || nextReportingType === 'DIRECT_GM') {
        if (resolvedManagerId && (await wouldCreateCycle(emp._id, resolvedManagerId))) {
          return res.status(400).json({
            success: false,
            message: 'Cannot assign self or create a circular reporting chain',
          });
        }
        const mgr = resolvedManagerId
          ? await Employee.findById(resolvedManagerId).select('division designation')
          : null;
        if (resolvedManagerId && !mgr) {
          return res.status(404).json({ success: false, message: 'Reporting manager not found' });
        }
        const check = validateReportingRule(
          emp.designation,
          mgr,
          emp.division,
          req.body.allowCrossDivision,
          nextReportingType
        );
        if (!check.valid) return res.status(400).json({ success: false, message: check.message });
      }

      const prevManager = emp.reportingTo;
      const prevReportingType = emp.reportingType || 'STANDARD';
      emp.reportingType = nextReportingType;
      emp.reportingTo = resolvedManagerId;
      await emp.save();

      const histPayload = {
        employee: emp._id,
        action: 'MANAGER_CHANGE',
        before: { reportingType: prevReportingType, reportingTo: prevManager },
        after: { reportingType: nextReportingType, reportingTo: emp.reportingTo },
        effectiveAt: effectiveDate ? new Date(effectiveDate) : new Date(),
        effectiveFrom: (effectiveDate ? String(effectiveDate) : new Date().toISOString()).slice(0, 10),
        reason: reason || `Reporting updated (${nextReportingType})`,
        changedBy: req.user._id,
        branch: emp.branch,
      };

      await Promise.all([
        EmployeeHistory.create(histPayload),
        ReportingHistory.create(histPayload),
      ]);

      res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
    } catch (e) {
      next(e);
    }
  }
);

// PUT /employees/:id/salary — Admin only; computes Annual CTC = Monthly Salary * 12
router.put('/:id/salary', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const { monthlySalary, salaryEffectiveDate, salaryStatus, reason } = req.body;
    if (monthlySalary === undefined || monthlySalary === '') {
      return res.status(400).json({ success: false, message: 'monthlySalary is required' });
    }

    const emp = await Employee.findById(req.params.id);
    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });

    const newMonthly = Number(monthlySalary);
    const newCTC = calculateAnnualCTC(newMonthly);
    const prevMonthly = emp.monthlySalary || 0;
    const prevCTC = emp.annualCTC || 0;

    emp.monthlySalary = newMonthly;
    emp.annualCTC = newCTC;
    emp.salaryEffectiveDate = salaryEffectiveDate ? new Date(salaryEffectiveDate) : new Date();
    if (salaryStatus && ['ACTIVE', 'INACTIVE'].includes(salaryStatus)) {
      emp.salaryStatus = salaryStatus;
    }
    await emp.save();

    await Promise.all([
      SalaryHistory.create({
        employee: emp._id,
        previousMonthlySalary: prevMonthly,
        newMonthlySalary: newMonthly,
        previousAnnualCTC: prevCTC,
        newAnnualCTC: newCTC,
        effectiveDate: emp.salaryEffectiveDate,
        reason: reason || 'Salary updated',
        updatedBy: req.user._id,
      }),
      ActivityLog.create({
        actor: req.user._id,
        action: 'SALARY_UPDATED',
        entityType: 'Employee',
        entityId: emp._id,
        details: { employeeId: emp.employeeId, effectiveDate: emp.salaryEffectiveDate },
      }),
    ]);

    res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ success: false, message: e.message });
    next(e);
  }
});

// GET /employees/:id/salary-history — Requires salary view permission
router.get('/:id/salary-history', requireAuth, async (req, res, next) => {
  try {
    if (!canViewSalary(req.user)) {
      return res.status(403).json({ success: false, message: 'Not authorized to view salary history' });
    }
    const history = await SalaryHistory.find({ employee: req.params.id })
      .populate('updatedBy', 'email role')
      .sort({ effectiveDate: -1, createdAt: -1 });
    res.json({ success: true, data: history });
  } catch (e) {
    next(e);
  }
});

// POST /employees/:id/exit — Mark exited/inactive & release position for replacement
router.post(
  '/:id/exit',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER'),
  async (req, res, next) => {
    try {
      const { exitStatus = 'RESIGNED', exitDate, reason } = req.body;
      if (!['INACTIVE', 'RESIGNED', 'TERMINATED'].includes(exitStatus)) {
        return res.status(400).json({ success: false, message: 'Invalid exitStatus' });
      }

      const emp = await Employee.findById(req.params.id);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, emp.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      await runWithOptionalTx(async (session) => {
        const prevPos = emp.position;
        const prevStatus = emp.status;

        emp.status = exitStatus;
        emp.position = null;
        await emp.save({ session: session || undefined });

        if (prevPos) {
          await syncPositionVacancy(prevPos, session);
          await PositionHistory.create(
            [
              {
                position: prevPos,
                action: 'POSITION_VACATED',
                before: { employeeId: emp.employeeId, employeeName: emp.name },
                after: { status: 'VACANT' },
                changedBy: req.user._id,
                remarks: reason || `${emp.name} exited (${exitStatus})`,
              },
            ],
            { session: session || undefined }
          );
        }

        await EmployeeHistory.create(
          [
            {
              employee: emp._id,
              action: 'EXIT',
              before: { status: prevStatus, position: prevPos },
              after: { status: exitStatus, position: null },
              effectiveAt: exitDate ? new Date(exitDate) : new Date(),
              reason: reason || `Employee marked ${exitStatus}`,
              changedBy: req.user._id,
              branch: emp.branch,
            },
          ],
          { session: session || undefined }
        );

        await ActivityLog.create(
          [
            {
              actor: req.user._id,
              action: 'EMPLOYEE_EXIT',
              entityType: 'Employee',
              entityId: emp._id,
              details: { employeeId: emp.employeeId, exitStatus, releasedPosition: prevPos },
            },
          ],
          { session: session || undefined }
        );
      });

      res.json({ success: true, data: sanitizeEmployee(emp, req.user) });
    } catch (e) {
      next(e);
    }
  }
);

module.exports = router;
