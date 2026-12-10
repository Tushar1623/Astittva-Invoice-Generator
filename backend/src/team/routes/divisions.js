const express = require('express');
const { Division, Employee, Position, Branch, ActivityLog } = require('../models');
const { requireAuth, allow } = require('../auth');
const { nextDivisionId } = require('../ids');

const router = express.Router();

// GET /divisions — List divisions with live employee & vacant seat counts
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.branchId) filter.branch = req.query.branchId;
    if (req.query.generalManagerId) filter.generalManager = req.query.generalManagerId;
    if (req.query.status) filter.status = req.query.status;

    // Role-based scoping
    if (req.user.role === 'GENERAL_MANAGER') {
      if (req.user.employee) filter.generalManager = req.user.employee;
      else if (req.user.branch) filter.branch = req.user.branch._id;
    } else if (['MANAGER', 'DEPUTY_MANAGER'].includes(req.user.role)) {
      if (req.user.division) filter._id = req.user.division;
      else if (req.user.branch) filter.branch = req.user.branch._id;
    }

    const divisions = await Division.find(filter)
      .populate('branch', 'name code')
      .populate('generalManager', 'name employeeId designation')
      .sort({ divisionName: 1 })
      .lean();

    const divIds = divisions.map((d) => d._id);
    const [employees, positions] = await Promise.all([
      Employee.find({ division: { $in: divIds } }).select('division status position').lean(),
      Position.find({ division: { $in: divIds }, status: { $ne: 'INACTIVE' } }).select('division approvedHeadcount').lean(),
    ]);

    const statsMap = new Map();
    for (const id of divIds) {
      statsMap.set(String(id), { totalEmployees: 0, activeEmployees: 0, inactiveEmployees: 0, approvedSeats: 0, filledSeats: 0 });
    }

    for (const e of employees) {
      const s = statsMap.get(String(e.division));
      if (!s) continue;
      s.totalEmployees += 1;
      if (e.status === 'ACTIVE' || e.status === 'ON_LEAVE') {
        s.activeEmployees += 1;
        if (e.position) s.filledSeats += 1;
      } else {
        s.inactiveEmployees += 1;
      }
    }

    for (const p of positions) {
      const s = statsMap.get(String(p.division));
      if (s) s.approvedSeats += p.approvedHeadcount || 1;
    }

    const enriched = divisions.map((d) => {
      const s = statsMap.get(String(d._id)) || { totalEmployees: 0, activeEmployees: 0, inactiveEmployees: 0, approvedSeats: 0, filledSeats: 0 };
      return {
        ...d,
        stats: {
          ...s,
          vacantPositions: Math.max(0, s.approvedSeats - s.filledSeats),
        },
      };
    });

    res.json({ success: true, data: enriched });
  } catch (e) {
    next(e);
  }
});

// GET /divisions/gm/dashboard — GM Dashboard (all divisions under a GM)
router.get('/gm/dashboard', requireAuth, allow('ADMIN', 'GENERAL_MANAGER'), async (req, res, next) => {
  try {
    let gmId = req.query.generalManagerId;
    if (req.user.role === 'GENERAL_MANAGER') {
      gmId = req.user.employee ? String(req.user.employee) : null;
    }

    const gmFilter = { designation: 'GENERAL_MANAGER', status: 'ACTIVE' };
    if (req.query.branchId) gmFilter.branch = req.query.branchId;
    const gms = await Employee.find(gmFilter).populate('branch', 'name code').sort({ name: 1 }).lean();

    if (!gmId && gms.length > 0) gmId = String(gms[0]._id);

    if (!gmId) {
      return res.json({
        success: true,
        data: { gms: [], selectedGm: null, summary: { totalEmployees: 0, activeEmployees: 0, inactiveEmployees: 0, vacantPositions: 0 }, divisions: [] },
      });
    }

    const selectedGm = gms.find((g) => String(g._id) === String(gmId)) || (await Employee.findById(gmId).populate('branch', 'name code').lean());
    const divisions = await Division.find({ generalManager: gmId }).populate('branch', 'name code').sort({ divisionName: 1 }).lean();
    const divIds = divisions.map((d) => d._id);

    const [employees, positions] = await Promise.all([
      Employee.find({ $or: [{ generalManager: gmId }, { division: { $in: divIds } }] })
        .populate('division', 'divisionId divisionName divisionCode')
        .populate('branch', 'name code')
        .populate('reportingTo', 'name employeeId')
        .lean(),
      Position.find({ $or: [{ generalManager: gmId }, { division: { $in: divIds } }], status: { $ne: 'INACTIVE' } }).lean(),
    ]);

    const activeEmployees = employees.filter((e) => e.status === 'ACTIVE' || e.status === 'ON_LEAVE').length;
    const inactiveEmployees = employees.length - activeEmployees;
    const approvedSeats = positions.reduce((s, p) => s + (p.approvedHeadcount || 1), 0);
    const filledSeats = employees.filter((e) => (e.status === 'ACTIVE' || e.status === 'ON_LEAVE') && e.position).length;

    const divisionBreakdown = divisions.map((div) => {
      const divEmps = employees.filter((e) => String(e.division?._id || e.division) === String(div._id));
      const divActive = divEmps.filter((e) => e.status === 'ACTIVE' || e.status === 'ON_LEAVE').length;
      const divPos = positions.filter((p) => String(p.division) === String(div._id));
      const divApproved = divPos.reduce((s, p) => s + (p.approvedHeadcount || 1), 0);
      const divFilled = divEmps.filter((e) => (e.status === 'ACTIVE' || e.status === 'ON_LEAVE') && e.position).length;
      return {
        ...div,
        totalEmployees: divEmps.length,
        activeEmployees: divActive,
        inactiveEmployees: divEmps.length - divActive,
        vacantPositions: Math.max(0, divApproved - divFilled),
        employees: divEmps,
      };
    });

    res.json({
      success: true,
      data: {
        gms,
        selectedGm,
        summary: {
          totalEmployees: employees.length,
          activeEmployees,
          inactiveEmployees,
          vacantPositions: Math.max(0, approvedSeats - filledSeats),
        },
        divisions: divisionBreakdown,
      },
    });
  } catch (e) {
    next(e);
  }
});

// GET /divisions/:id — Single division with employees & reporting tree
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const division = await Division.findById(req.params.id)
      .populate('branch', 'name code')
      .populate('generalManager', 'name employeeId designation');

    if (!division) return res.status(404).json({ success: false, message: 'Division not found' });

    if (
      req.user.role === 'GENERAL_MANAGER' &&
      req.user.employee &&
      String(division.generalManager?._id || division.generalManager) !== String(req.user.employee)
    ) {
      return res.status(403).json({ success: false, message: 'Access denied for this division' });
    }

    const [employees, positions] = await Promise.all([
      Employee.find({ division: division._id })
        .populate('reportingTo', 'name employeeId designation')
        .populate('position', 'positionId positionName')
        .lean(),
      Position.find({ division: division._id, status: { $ne: 'INACTIVE' } }).lean(),
    ]);

    const empMap = new Map(employees.filter((e) => e.status === 'ACTIVE' || e.status === 'ON_LEAVE').map((e) => [String(e._id), { ...e, children: [] }]));
    const roots = [];
    for (const node of empMap.values()) {
      const parent = node.reportingTo && empMap.get(String(node.reportingTo._id || node.reportingTo));
      if (parent) parent.children.push(node);
      else roots.push(node);
    }

    res.json({ success: true, data: { division, employees, positions, hierarchy: roots } });
  } catch (e) {
    next(e);
  }
});

// POST /divisions — Admin creates division
router.post('/', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const { divisionName, divisionCode, branchId, generalManagerId, description } = req.body;
    if (!divisionName || !divisionCode || !branchId) {
      return res.status(400).json({ success: false, message: 'divisionName, divisionCode and branchId are required' });
    }

    const branch = await Branch.findById(branchId);
    if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });

    if (generalManagerId) {
      const gm = await Employee.findById(generalManagerId);
      if (!gm || gm.designation !== 'GENERAL_MANAGER') {
        return res.status(400).json({ success: false, message: 'Selected employee must be a General Manager' });
      }
    }

    const division = await Division.create({
      divisionId: await nextDivisionId(),
      divisionName: divisionName.trim(),
      divisionCode: divisionCode.trim().toUpperCase(),
      branch: branchId,
      generalManager: generalManagerId || null,
      description: description || '',
      status: 'ACTIVE',
    });

    await ActivityLog.create({
      actor: req.user._id,
      action: 'DIVISION_CREATED',
      entityType: 'Division',
      entityId: division._id,
      details: { divisionId: division.divisionId, divisionName: division.divisionName, branchId },
    });

    const populated = await Division.findById(division._id)
      .populate('branch', 'name code')
      .populate('generalManager', 'name employeeId designation');

    res.status(201).json({ success: true, data: populated });
  } catch (e) {
    next(e);
  }
});

// PUT /divisions/:id — Admin edits division / assigns GM
router.put('/:id', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const division = await Division.findById(req.params.id);
    if (!division) return res.status(404).json({ success: false, message: 'Division not found' });

    if (req.body.divisionName) division.divisionName = req.body.divisionName.trim();
    if (req.body.divisionCode) division.divisionCode = req.body.divisionCode.trim().toUpperCase();
    if (req.body.description !== undefined) division.description = req.body.description;
    if (req.body.branchId) division.branch = req.body.branchId;
    if (req.body.generalManagerId !== undefined) {
      if (req.body.generalManagerId) {
        const gm = await Employee.findById(req.body.generalManagerId);
        if (!gm || gm.designation !== 'GENERAL_MANAGER') {
          return res.status(400).json({ success: false, message: 'Assigned manager must be a General Manager' });
        }
        division.generalManager = gm._id;
      } else {
        division.generalManager = null;
      }
    }

    await division.save();

    const populated = await Division.findById(division._id)
      .populate('branch', 'name code')
      .populate('generalManager', 'name employeeId designation');

    res.json({ success: true, data: populated });
  } catch (e) {
    next(e);
  }
});

// PATCH /divisions/:id/status — Activate/deactivate division
router.patch('/:id/status', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['ACTIVE', 'INACTIVE'].includes(status)) {
      return res.status(400).json({ success: false, message: 'status must be ACTIVE or INACTIVE' });
    }

    const division = await Division.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!division) return res.status(404).json({ success: false, message: 'Division not found' });

    res.json({ success: true, data: division });
  } catch (e) {
    next(e);
  }
});

// DELETE /divisions/:id — Refuse delete if any employee uses this division
router.delete('/:id', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const div = await Division.findById(req.params.id);
    if (!div) return res.status(404).json({ success: false, message: 'Division not found' });
    const inUseCount = await Employee.countDocuments({ division: div._id });
    if (inUseCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete division "${div.divisionName}" because ${inUseCount} employee(s) belong to it.`,
      });
    }
    await Division.findByIdAndDelete(div._id);
    res.json({ success: true, message: 'Division deleted' });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
