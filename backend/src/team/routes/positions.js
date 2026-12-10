const express = require('express');
const {
  Position,
  Employee,
  Branch,
  PositionHistory,
  EmployeeHistory,
  ActivityLog,
  DESIGNATION_ENUM,
} = require('../models');
const { requireAuth, allow } = require('../auth');
const { nextPositionId, DESIGNATION_LEVELS } = require('../ids');

const router = express.Router();

function canAccessBranch(user, branchId) {
  if (user.role === 'ADMIN') return true;
  return Boolean(user.branch?._id && String(user.branch._id) === String(branchId));
}

// GET /positions — With live filledCount & vacantCount
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const filter = req.user.role === 'ADMIN' ? {} : { branch: req.user.branch?._id || null };
    if (req.user.role === 'ADMIN' && req.query.branchId) filter.branch = req.query.branchId;
    if (req.query.generalManagerId) filter.generalManager = req.query.generalManagerId;
    if (req.query.divisionId) filter.division = req.query.divisionId;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.designation) filter.designation = req.query.designation;

    const positions = await Position.find(filter)
      .populate('branch', 'name code')
      .populate('generalManager', 'name employeeId designation')
      .populate('division', 'divisionId divisionName divisionCode')
      .populate('department', 'name code')
      .populate('reportsToPosition', 'positionId positionName designation')
      .populate('assignedEmployee', 'name employeeId designation status')
      .sort({ reportingLevel: 1, createdAt: -1 })
      .lean();

    const posIds = positions.map((p) => p._id);
    const activeEmployees = await Employee.find({
      position: { $in: posIds },
      status: { $in: ['ACTIVE', 'ON_LEAVE'] },
    })
      .select('name employeeId designation status position')
      .lean();

    const byPos = new Map();
    for (const emp of activeEmployees) {
      const key = String(emp.position);
      if (!byPos.has(key)) byPos.set(key, []);
      byPos.get(key).push(emp);
    }

    const enriched = positions.map((p) => {
      const assignedList = byPos.get(String(p._id)) || [];
      const approved = p.approvedHeadcount || 1;
      const filled = assignedList.length;
      const vacant = p.status === 'INACTIVE' ? 0 : Math.max(0, approved - filled);
      return {
        ...p,
        approvedHeadcount: approved,
        filledCount: filled,
        vacantCount: vacant,
        assignedEmployees: assignedList,
      };
    });

    res.json({ success: true, data: enriched });
  } catch (e) {
    next(e);
  }
});

// GET /positions/:id
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const pos = await Position.findById(req.params.id)
      .populate('branch', 'name code')
      .populate('department', 'name code')
      .populate('reportsToPosition', 'positionId positionName designation')
      .populate('assignedEmployee', 'name employeeId designation status');

    if (!pos) return res.status(404).json({ success: false, message: 'Position not found' });
    if (!canAccessBranch(req.user, pos.branch?._id || pos.branch)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const history = await PositionHistory.find({ position: pos._id })
      .populate('changedBy', 'email role')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: { position: pos, history } });
  } catch (e) {
    next(e);
  }
});

// POST /positions
router.post(
  '/',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const {
        positionName,
        designation,
        branchId,
        generalManagerId,
        divisionId,
        departmentId,
        reportingLevel,
        reportsToPositionId,
        approvedHeadcount,
      } = req.body;

      if (!designation || !branchId || !DESIGNATION_ENUM.includes(designation)) {
        return res.status(400).json({ success: false, message: 'Valid designation and branchId required' });
      }
      if (!canAccessBranch(req.user, branchId)) {
        return res.status(403).json({ success: false, message: 'Access denied for this branch' });
      }

      const branch = await Branch.findById(branchId);
      if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });

      const pos = await Position.create({
        positionId: await nextPositionId(),
        positionName: (positionName || designation.replace(/_/g, ' ')).trim(),
        designation,
        branch: branchId,
        generalManager: generalManagerId || null,
        division: divisionId || null,
        department: departmentId || null,
        reportingLevel: Number(reportingLevel) || DESIGNATION_LEVELS[designation] || 1,
        reportsToPosition: reportsToPositionId || null,
        approvedHeadcount: Math.max(1, Number(approvedHeadcount) || 1),
        status: 'VACANT',
      });

      await PositionHistory.create({
        position: pos._id,
        action: 'POSITION_CREATED',
        after: { positionId: pos.positionId, positionName: pos.positionName, approvedHeadcount: pos.approvedHeadcount },
        changedBy: req.user._id,
        remarks: 'Position created',
      });

      res.status(201).json({ success: true, data: pos });
    } catch (e) {
      next(e);
    }
  }
);

// PUT /positions/:id
router.put(
  '/:id',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER'),
  async (req, res, next) => {
    try {
      const pos = await Position.findById(req.params.id);
      if (!pos) return res.status(404).json({ success: false, message: 'Position not found' });
      if (!canAccessBranch(req.user, pos.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      const before = {
        positionName: pos.positionName,
        approvedHeadcount: pos.approvedHeadcount,
        reportsToPosition: pos.reportsToPosition,
      };

      if (req.body.positionName) pos.positionName = req.body.positionName.trim();
      if (req.body.departmentId !== undefined) pos.department = req.body.departmentId || null;
      if (req.body.reportingLevel) pos.reportingLevel = Number(req.body.reportingLevel);
      if (req.body.reportsToPositionId !== undefined) pos.reportsToPosition = req.body.reportsToPositionId || null;
      if (req.body.approvedHeadcount) pos.approvedHeadcount = Math.max(1, Number(req.body.approvedHeadcount));

      const filledCount = await Employee.countDocuments({
        position: pos._id,
        status: { $in: ['ACTIVE', 'ON_LEAVE'] },
      });
      if (pos.status !== 'INACTIVE') {
        pos.filledHeadcount = filledCount;
        pos.status = filledCount >= pos.approvedHeadcount ? 'FILLED' : 'VACANT';
      }

      await pos.save();

      await PositionHistory.create({
        position: pos._id,
        action: 'POSITION_UPDATED',
        before,
        after: {
          positionName: pos.positionName,
          approvedHeadcount: pos.approvedHeadcount,
          reportsToPosition: pos.reportsToPosition,
        },
        changedBy: req.user._id,
        remarks: 'Position updated',
      });

      res.json({ success: true, data: pos });
    } catch (e) {
      next(e);
    }
  }
);

// PATCH /positions/:id/status — Mark vacant or deactivate (preserve history)
router.patch(
  '/:id/status',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER'),
  async (req, res, next) => {
    try {
      const { status, remarks } = req.body;
      if (!['VACANT', 'INACTIVE'].includes(status)) {
        return res.status(400).json({ success: false, message: 'status must be VACANT or INACTIVE' });
      }

      const pos = await Position.findById(req.params.id);
      if (!pos) return res.status(404).json({ success: false, message: 'Position not found' });
      if (!canAccessBranch(req.user, pos.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }

      const activeAssignees = await Employee.countDocuments({
        position: pos._id,
        status: { $in: ['ACTIVE', 'ON_LEAVE'] },
      });

      if (status === 'INACTIVE' && activeAssignees > 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot deactivate a position with active assigned employees',
        });
      }

      if (status === 'VACANT' && activeAssignees > 0) {
        await Employee.updateMany({ position: pos._id }, { $set: { position: null } });
        pos.assignedEmployee = null;
      }

      const prev = pos.status;
      pos.status = status;
      await pos.save();

      await PositionHistory.create({
        position: pos._id,
        action: status === 'INACTIVE' ? 'POSITION_DEACTIVATED' : 'POSITION_MARKED_VACANT',
        before: { status: prev },
        after: { status },
        changedBy: req.user._id,
        remarks: remarks || `Position marked ${status}`,
      });

      res.json({ success: true, data: pos });
    } catch (e) {
      next(e);
    }
  }
);

// POST /positions/:id/assign — Assign employee to position
router.post(
  '/:id/assign',
  requireAuth,
  allow('ADMIN', 'GENERAL_MANAGER'),
  async (req, res, next) => {
    try {
      const { employeeId, remarks } = req.body;
      if (!employeeId) {
        return res.status(400).json({ success: false, message: 'employeeId is required' });
      }

      const [pos, emp] = await Promise.all([
        Position.findById(req.params.id),
        Employee.findById(employeeId),
      ]);
      if (!pos) return res.status(404).json({ success: false, message: 'Position not found' });
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (!canAccessBranch(req.user, pos.branch)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
      if (pos.status === 'INACTIVE') {
        return res.status(400).json({ success: false, message: 'Cannot assign to an inactive position' });
      }

      const filledCount = await Employee.countDocuments({
        position: pos._id,
        status: { $in: ['ACTIVE', 'ON_LEAVE'] },
        _id: { $ne: emp._id },
      });
      if (filledCount >= (pos.approvedHeadcount || 1)) {
        return res.status(400).json({ success: false, message: 'Position has no vacant seats' });
      }

      const prevPosId = emp.position;
      emp.position = pos._id;
      emp.branch = pos.branch;
      await emp.save();

      if (prevPosId && String(prevPosId) !== String(pos._id)) {
        const prevPos = await Position.findById(prevPosId);
        if (prevPos && prevPos.status !== 'INACTIVE') {
          const prevFilled = await Employee.countDocuments({
            position: prevPos._id,
            status: { $in: ['ACTIVE', 'ON_LEAVE'] },
          });
          prevPos.status = prevFilled >= (prevPos.approvedHeadcount || 1) ? 'FILLED' : 'VACANT';
          if (String(prevPos.assignedEmployee) === String(emp._id)) prevPos.assignedEmployee = null;
          await prevPos.save();
        }
      }

      pos.assignedEmployee = emp._id;
      pos.filledHeadcount = filledCount + 1;
      pos.status = filledCount + 1 >= (pos.approvedHeadcount || 1) ? 'FILLED' : 'VACANT';
      await pos.save();

      await Promise.all([
        PositionHistory.create({
          position: pos._id,
          action: 'EMPLOYEE_ASSIGNED',
          after: { employeeId: emp.employeeId, employeeName: emp.name },
          changedBy: req.user._id,
          remarks: remarks || `Assigned ${emp.name}`,
        }),
        EmployeeHistory.create({
          employee: emp._id,
          action: 'POSITION_ASSIGNED',
          before: { position: prevPosId },
          after: { position: pos._id },
          changedBy: req.user._id,
          branch: emp.branch,
          reason: remarks || `Assigned to position ${pos.positionId}`,
        }),
        ActivityLog.create({
          actor: req.user._id,
          action: 'POSITION_ASSIGNED',
          entityType: 'Position',
          entityId: pos._id,
          details: { positionId: pos.positionId, employeeId: emp.employeeId },
        }),
      ]);

      res.json({ success: true, data: pos });
    } catch (e) {
      next(e);
    }
  }
);

// GET /positions/:id/history
router.get('/:id/history', requireAuth, async (req, res, next) => {
  try {
    const history = await PositionHistory.find({ position: req.params.id })
      .populate('changedBy', 'email role')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: history });
  } catch (e) {
    next(e);
  }
});

// DELETE /positions/:id — Refuse delete if any employee uses this position
router.delete('/:id', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const pos = await Position.findById(req.params.id);
    if (!pos) return res.status(404).json({ success: false, message: 'Position not found' });
    const inUseCount = await Employee.countDocuments({ position: pos._id, status: { $ne: 'TERMINATED' } });
    if (inUseCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete position "${pos.positionName}" because ${inUseCount} employee(s) are assigned to it. Deactivate it instead.`,
      });
    }
    await Position.findByIdAndDelete(pos._id);
    res.json({ success: true, message: 'Position deleted' });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
