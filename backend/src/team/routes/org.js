const express = require('express');
const {
  Branch,
  Division,
  Department,
  Designation,
  Employee,
  Position,
  EmployeeHistory,
  PositionHistory,
  ReportingHistory,
  ActivityLog,
} = require('../models');
const { requireAuth, allow } = require('../auth');
const { validateReportingRule } = require('../hierarchyRules');

const router = express.Router();

// Dashboard stats for Employee Management section
router.get('/dashboard/stats', requireAuth, async (req, res, next) => {
  try {
    const empFilter = req.user.role === 'ADMIN' ? {} : { branch: req.user.branch?._id || null };
    const posFilter = req.user.role === 'ADMIN' ? {} : { branch: req.user.branch?._id || null };
    const branchFilter = req.user.role === 'ADMIN' ? {} : { _id: req.user.branch?._id || null };

    const [
      totalEmployees,
      activeEmployees,
      inactiveEmployees,
      onLeaveEmployees,
      totalBranches,
      totalDesignations,
      positions,
      recentEmployees,
    ] = await Promise.all([
      Employee.countDocuments(empFilter),
      Employee.countDocuments({ ...empFilter, status: 'ACTIVE' }),
      Employee.countDocuments({ ...empFilter, status: { $in: ['INACTIVE', 'RESIGNED', 'TERMINATED'] } }),
      Employee.countDocuments({ ...empFilter, status: 'ON_LEAVE' }),
      Branch.countDocuments({ ...branchFilter, isActive: true }),
      Designation.countDocuments({ isActive: true }),
      Position.find({ ...posFilter, status: { $ne: 'INACTIVE' } }).select('approvedHeadcount').lean(),
      Employee.find(empFilter)
        .populate('branch', 'name code')
        .populate('reportingTo', 'name employeeId')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const approvedSeats = positions.reduce((sum, p) => sum + (p.approvedHeadcount || 1), 0);
    const filledSeats = await Employee.countDocuments({
      ...empFilter,
      position: { $ne: null },
      status: { $in: ['ACTIVE', 'ON_LEAVE'] },
    });

    let salaryStats = null;
    if (req.user.role === 'ADMIN' || Boolean(req.user.canViewSalary)) {
      const salaried = await Employee.find({
        ...empFilter,
        status: { $in: ['ACTIVE', 'ON_LEAVE'] },
        salaryStatus: 'ACTIVE',
      })
        .populate('branch', 'name')
        .populate('division', 'divisionName')
        .select('employeeId name designation monthlySalary annualCTC branch division')
        .lean();

      const divTotals = new Map();
      const branchTotals = new Map();
      let totalMonthlySalary = 0;
      let totalAnnualCTC = 0;

      for (const e of salaried) {
        const m = e.monthlySalary || 0;
        const c = e.annualCTC || 0;
        totalMonthlySalary += m;
        totalAnnualCTC += c;
        const dName = e.division?.divisionName || 'Unassigned';
        const bName = e.branch?.name || 'Unassigned';
        divTotals.set(dName, (divTotals.get(dName) || 0) + c);
        branchTotals.set(bName, (branchTotals.get(bName) || 0) + c);
      }

      salaryStats = {
        totalMonthlySalary,
        totalAnnualCTC,
        byDivision: Array.from(divTotals.entries()).map(([name, annualCTC]) => ({ name, annualCTC })),
        byBranch: Array.from(branchTotals.entries()).map(([name, annualCTC]) => ({ name, annualCTC })),
        employeeSalaries: salaried,
      };
    }

    res.json({
      success: true,
      data: {
        totalEmployees,
        activeEmployees,
        inactiveEmployees,
        onLeaveEmployees,
        totalBranches,
        totalDesignations: totalDesignations || 5,
        totalPositions: positions.length,
        approvedSeats,
        filledSeats,
        vacantSeats: Math.max(0, approvedSeats - filledSeats),
        recentEmployees,
        salaryStats,
      },
    });
  } catch (e) {
    next(e);
  }
});

// Branches
router.get('/branches', requireAuth, async (req, res, next) => {
  try {
    const f = req.user.role === 'ADMIN' ? {} : { _id: req.user.branch?._id || null };
    res.json({ success: true, data: await Branch.find(f).sort({ name: 1 }) });
  } catch (e) {
    next(e);
  }
});

router.post('/branches', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const { name, code, address } = req.body;
    if (!name || !code) return res.status(400).json({ success: false, message: 'name and code required' });
    const b = await Branch.create({ name: name.trim(), code: code.trim().toUpperCase(), address: address || '' });
    res.status(201).json({ success: true, data: b });
  } catch (e) {
    next(e);
  }
});

router.put('/branches/:id', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const b = await Branch.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!b) return res.status(404).json({ success: false, message: 'Branch not found' });
    res.json({ success: true, data: b });
  } catch (e) {
    next(e);
  }
});

// Departments
router.get('/departments', requireAuth, async (req, res, next) => {
  try {
    const f = {};
    if (req.query.branchId) f.branch = req.query.branchId;
    res.json({ success: true, data: await Department.find(f).populate('branch', 'name code').sort({ name: 1 }) });
  } catch (e) {
    next(e);
  }
});

router.post('/departments', requireAuth, allow('ADMIN', 'GENERAL_MANAGER'), async (req, res, next) => {
  try {
    const { name, code, branchId } = req.body;
    if (!name || !code) return res.status(400).json({ success: false, message: 'name and code required' });
    const d = await Department.create({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      branch: branchId || req.user.branch?._id || null,
    });
    res.status(201).json({ success: true, data: d });
  } catch (e) {
    next(e);
  }
});

// Designations
router.get('/designations', requireAuth, async (req, res, next) => {
  try {
    res.json({ success: true, data: await Designation.find().sort({ hierarchyLevel: 1, name: 1 }) });
  } catch (e) {
    next(e);
  }
});

router.post('/designations', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const { name, code, hierarchyLevel } = req.body;
    if (!name || !code) return res.status(400).json({ success: false, message: 'name and code required' });
    const d = await Designation.create({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      hierarchyLevel: Number(hierarchyLevel) || 4,
    });
    res.status(201).json({ success: true, data: d });
  } catch (e) {
    next(e);
  }
});

router.put('/designations/:id', requireAuth, allow('ADMIN'), async (req, res, next) => {
  try {
    const d = await Designation.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!d) return res.status(404).json({ success: false, message: 'Designation not found' });
    res.json({ success: true, data: d });
  } catch (e) {
    next(e);
  }
});

// Organization Hierarchy: Branch -> General Manager -> Division -> Manager -> Team Members
async function buildHierarchy(req, res, next) {
  try {
    const branchId = req.user.role === 'ADMIN' ? req.query.branchId : req.user.branch?._id;
    const generalManagerId = req.query.generalManagerId || (req.user.role === 'GENERAL_MANAGER' ? req.user.employee : null);
    const divisionId = req.query.divisionId || (['MANAGER', 'DEPUTY_MANAGER'].includes(req.user.role) ? req.user.division : null);
    const search = String(req.query.search || '').trim().toLowerCase();

    const empFilter = { status: { $in: ['ACTIVE', 'ON_LEAVE'] } };
    const posFilter = { status: { $ne: 'INACTIVE' } };
    const divFilter = { status: 'ACTIVE' };
    const branchFilter = { isActive: true };

    if (branchId) {
      empFilter.branch = branchId;
      posFilter.branch = branchId;
      divFilter.branch = branchId;
      branchFilter._id = branchId;
    }
    if (generalManagerId) {
      empFilter.$or = [{ generalManager: generalManagerId }, { _id: generalManagerId }];
      posFilter.generalManager = generalManagerId;
      divFilter.generalManager = generalManagerId;
    }
    if (divisionId) {
      empFilter.division = divisionId;
      posFilter.division = divisionId;
      divFilter._id = divisionId;
    }

    const [branches, divisions, employees, positions] = await Promise.all([
      Branch.find(branchFilter).sort({ name: 1 }).lean(),
      Division.find(divFilter).populate('generalManager', 'name employeeId designation').sort({ divisionName: 1 }).lean(),
      Employee.find(empFilter)
        .populate('branch', 'name code')
        .populate('division', 'divisionId divisionName divisionCode')
        .populate('generalManager', 'name employeeId designation')
        .populate('position', 'positionId positionName')
        .lean(),
      Position.find(posFilter).populate('branch', 'name code').populate('division', 'divisionId divisionName').lean(),
    ]);

    const filteredEmployees = search
      ? employees.filter((e) => e.name.toLowerCase().includes(search) || e.employeeId.toLowerCase().includes(search))
      : employees;

    // Flat reporting tree for backward compatibility
    const empMap = new Map(filteredEmployees.map((e) => [String(e._id), { ...e, nodeType: 'EMPLOYEE', children: [] }]));
    const roots = [];
    for (const node of empMap.values()) {
      const parent = node.reportingTo && empMap.get(String(node.reportingTo));
      if (parent) parent.children.push(node);
      else roots.push(node);
    }

    // Structured tree: Branch -> General Manager -> Division -> Team Tree
    const buildDivisionTree = (divId) => {
      const divEmps = filteredEmployees.filter((e) => String(e.division?._id || e.division) === String(divId) && e.designation !== 'GENERAL_MANAGER');
      const map = new Map(divEmps.map((e) => [String(e._id), { ...e, children: [] }]));
      const divRoots = [];
      for (const n of map.values()) {
        const p = n.reportingTo && map.get(String(n.reportingTo));
        if (p) p.children.push(n);
        else divRoots.push(n);
      }
      return divRoots;
    };

    const structuredBranches = branches.map((b) => {
      const branchGms = filteredEmployees.filter(
        (e) => String(e.branch?._id || e.branch) === String(b._id) && e.designation === 'GENERAL_MANAGER'
      );
      const gmNodes = branchGms.map((gm) => {
        const gmDivs = divisions.filter(
          (d) => String(d.branch) === String(b._id) && String(d.generalManager?._id || d.generalManager) === String(gm._id)
        );
        return {
          ...gm,
          divisions: gmDivs.map((d) => ({
            ...d,
            team: buildDivisionTree(d._id),
          })),
        };
      });

      const unassignedDivs = divisions
        .filter((d) => String(d.branch) === String(b._id) && !d.generalManager)
        .map((d) => ({ ...d, team: buildDivisionTree(d._id) }));

      return { ...b, generalManagers: gmNodes, unassignedDivisions: unassignedDivs };
    });

    const filledByPos = new Map();
    for (const e of employees) {
      if (e.position?._id) {
        const k = String(e.position._id);
        filledByPos.set(k, (filledByPos.get(k) || 0) + 1);
      }
    }

    const vacantPositions = positions
      .map((p) => {
        const filled = filledByPos.get(String(p._id)) || 0;
        const vacant = Math.max(0, (p.approvedHeadcount || 1) - filled);
        return vacant > 0 ? { ...p, nodeType: 'VACANT_POSITION', vacantSeats: vacant } : null;
      })
      .filter(Boolean);

    res.json({
      success: true,
      data: {
        branchId: branchId || null,
        structuredBranches,
        roots,
        vacantPositions,
      },
    });
  } catch (e) {
    next(e);
  }
}

router.get('/hierarchy', requireAuth, buildHierarchy);
router.get('/organization/hierarchy', requireAuth, buildHierarchy);

// Interactive Tree Builder: unified n-ary tree (Company -> GM -> Division -> Position / Employee)
router.get('/organization/tree', requireAuth, async (req, res, next) => {
  try {
    const branchId = req.user.role === 'ADMIN' ? req.query.branchId : req.user.branch?._id;
    const generalManagerId =
      req.query.generalManagerId || (req.user.role === 'GENERAL_MANAGER' ? req.user.employee : null);
    const divisionId =
      req.query.divisionId ||
      (['MANAGER', 'DEPUTY_MANAGER'].includes(req.user.role) ? req.user.division : null);
    const designationFilter = req.query.designation || '';
    const vacantOnly = req.query.vacantOnly === 'true';
    const search = String(req.query.search || '').trim().toLowerCase();

    const empFilter = { status: { $in: ['ACTIVE', 'ON_LEAVE'] } };
    const posFilter = { status: { $ne: 'INACTIVE' } };
    const divFilter = { status: 'ACTIVE' };
    const branchFilter = { isActive: true };

    if (branchId) {
      empFilter.branch = branchId;
      posFilter.branch = branchId;
      divFilter.branch = branchId;
      branchFilter._id = branchId;
    }
    if (generalManagerId) {
      empFilter.$or = [{ generalManager: generalManagerId }, { _id: generalManagerId }];
      posFilter.generalManager = generalManagerId;
      divFilter.generalManager = generalManagerId;
    }
    if (divisionId) {
      empFilter.division = divisionId;
      posFilter.division = divisionId;
      divFilter._id = divisionId;
    }

    const [branches, divisions, employees, positions] = await Promise.all([
      Branch.find(branchFilter).sort({ name: 1 }).lean(),
      Division.find(divFilter).populate('generalManager', 'name employeeId designation').sort({ divisionName: 1 }).lean(),
      Employee.find(empFilter)
        .populate('branch', 'name code')
        .populate('division', 'divisionId divisionName divisionCode')
        .populate('generalManager', 'name employeeId designation')
        .populate('position', 'positionId positionName')
        .lean(),
      Position.find(posFilter)
        .populate('branch', 'name code')
        .populate('division', 'divisionId divisionName')
        .lean(),
    ]);

    const matchesSearch = (text) => !search || String(text || '').toLowerCase().includes(search);

    const buildEmpSubtree = (divEmps, parentNodeId) => {
      const filtered = divEmps.filter((e) => {
        if (designationFilter && e.designation !== designationFilter) return false;
        if (search && !matchesSearch(`${e.name} ${e.employeeId} ${e.designation}`)) return false;
        return true;
      });
      const map = new Map(
        filtered.map((e) => [
          String(e._id),
          {
            id: `emp:${e._id}`,
            entityId: String(e._id),
            nodeType: 'EMPLOYEE',
            name: e.name,
            code: e.employeeId,
            designation: e.designation,
            assignedEmployees: [e],
            parentNodeId,
            branchId: String(e.branch?._id || e.branch || ''),
            divisionId: String(e.division?._id || e.division || ''),
            generalManagerId: String(e.generalManager?._id || e.generalManager || ''),
            reportingManagerId: e.reportingTo ? String(e.reportingTo) : null,
            reportingType: e.reportingType || 'STANDARD',
            positionId: e.position?._id ? String(e.position._id) : null,
            positionCode: e.position?.positionId || null,
            approvedHeadcount: 1,
            filledHeadcount: 1,
            status: e.status,
            children: [],
          },
        ])
      );

      const roots = [];
      for (const node of map.values()) {
        const mgrNode = node.reportingManagerId && map.get(node.reportingManagerId);
        if (mgrNode && node.reportingType !== 'DIRECT_GM') {
          node.parentNodeId = mgrNode.id;
          mgrNode.children.push(node);
        } else {
          roots.push(node);
        }
      }
      return roots;
    };

    const buildPositionNodes = (divPositions, divEmps, parentNodeId) => {
      const filledByPos = new Map();
      for (const e of divEmps) {
        const pid = e.position?._id ? String(e.position._id) : null;
        if (pid) {
          if (!filledByPos.has(pid)) filledByPos.set(pid, []);
          filledByPos.get(pid).push(e);
        }
      }

      return divPositions
        .map((p) => {
          const assigned = filledByPos.get(String(p._id)) || [];
          const approved = p.approvedHeadcount || 1;
          const filled = assigned.length;
          const vacant = Math.max(0, approved - filled);
          // Filled positions are already merged into their Employee node; only render separate Position nodes when vacant
          if (vacant === 0) return null;
          if (designationFilter && p.designation !== designationFilter) return null;
          if (search && !matchesSearch(`${p.positionName} ${p.positionId} ${p.designation}`)) return null;
          return {
            id: `pos:${p._id}`,
            entityId: String(p._id),
            nodeType: 'POSITION',
            name: p.positionName,
            code: p.positionId,
            designation: p.designation,
            assignedEmployees: assigned,
            parentNodeId,
            branchId: String(p.branch?._id || p.branch || ''),
            divisionId: String(p.division?._id || p.division || ''),
            generalManagerId: p.generalManager ? String(p.generalManager) : '',
            reportingManagerId: null,
            reportingType: 'STANDARD',
            approvedHeadcount: approved,
            filledHeadcount: filled,
            vacantCount: vacant,
            status: vacant > 0 ? 'VACANT' : 'FILLED',
            children: [],
          };
        })
        .filter(Boolean);
    };

    const companyNode = {
      id: 'company:astittva',
      entityId: 'company',
      nodeType: 'COMPANY',
      name: 'Astittva Marketing',
      code: 'COMPANY',
      designation: 'ADMIN',
      assignedEmployees: [],
      parentNodeId: null,
      branchId: '',
      divisionId: '',
      reportingManagerId: null,
      approvedHeadcount: positions.reduce((s, p) => s + (p.approvedHeadcount || 1), 0),
      filledHeadcount: employees.length,
      status: 'ACTIVE',
      children: [],
    };

    const gms = employees.filter((e) => e.designation === 'GENERAL_MANAGER');

    for (const branch of branches) {
      const branchGms = gms.filter((g) => String(g.branch?._id || g.branch) === String(branch._id));
      const branchDivs = divisions.filter((d) => String(d.branch) === String(branch._id));

      for (const gm of branchGms) {
        const gmNodeId = `gm:${gm._id}`;
        const gmDivs = branchDivs.filter(
          (d) => String(d.generalManager?._id || d.generalManager) === String(gm._id)
        );

        const gmNode = {
          id: gmNodeId,
          entityId: String(gm._id),
          nodeType: 'GM',
          name: gm.name,
          code: gm.employeeId,
          designation: 'GENERAL_MANAGER',
          assignedEmployees: [gm],
          parentNodeId: companyNode.id,
          branchId: String(branch._id),
          divisionId: '',
          generalManagerId: String(gm._id),
          reportingManagerId: null,
          reportingType: 'STANDARD',
          approvedHeadcount: 1,
          filledHeadcount: 1,
          status: gm.status,
          children: [],
        };

        // Direct-to-GM employees under this GM
        const directGmEmps = employees.filter(
          (e) =>
            e.designation !== 'GENERAL_MANAGER' &&
            e.reportingType === 'DIRECT_GM' &&
            String(e.reportingTo) === String(gm._id)
        );

        for (const div of gmDivs) {
          const divNodeId = `div:${div._id}`;
          const divEmps = employees.filter(
            (e) =>
              e.designation !== 'GENERAL_MANAGER' &&
              String(e.division?._id || e.division) === String(div._id) &&
              !(e.reportingType === 'DIRECT_GM' && String(e.reportingTo) === String(gm._id))
          );
          const divPositions = positions.filter((p) => String(p.division?._id || p.division) === String(div._id));

          const empRoots = vacantOnly ? [] : buildEmpSubtree(divEmps, divNodeId);
          const posNodes = buildPositionNodes(divPositions, employees, divNodeId);

          gmNode.children.push({
            id: divNodeId,
            entityId: String(div._id),
            nodeType: 'DIVISION',
            name: div.divisionName,
            code: div.divisionId,
            designation: div.divisionCode,
            assignedEmployees: [],
            parentNodeId: gmNodeId,
            branchId: String(branch._id),
            divisionId: String(div._id),
            generalManagerId: String(gm._id),
            reportingManagerId: String(gm._id),
            approvedHeadcount: divPositions.reduce((s, p) => s + (p.approvedHeadcount || 1), 0),
            filledHeadcount: divEmps.length,
            status: div.status,
            children: [...empRoots, ...posNodes],
          });
        }

        // Attach DIRECT_GM employees directly under the GM node with dotted connector flag
        if (!vacantOnly) {
          for (const dEmp of directGmEmps) {
            if (designationFilter && dEmp.designation !== designationFilter) continue;
            if (search && !matchesSearch(`${dEmp.name} ${dEmp.employeeId} ${dEmp.designation}`)) continue;
            gmNode.children.push({
              id: `emp:${dEmp._id}`,
              entityId: String(dEmp._id),
              nodeType: 'EMPLOYEE',
              name: dEmp.name,
              code: dEmp.employeeId,
              designation: dEmp.designation,
              assignedEmployees: [dEmp],
              parentNodeId: gmNodeId,
              branchId: String(dEmp.branch?._id || dEmp.branch || ''),
              divisionId: String(dEmp.division?._id || dEmp.division || ''),
              divisionName: dEmp.division?.divisionName || '',
              generalManagerId: String(gm._id),
              reportingManagerId: String(gm._id),
              reportingType: 'DIRECT_GM',
              approvedHeadcount: 1,
              filledHeadcount: 1,
              status: dEmp.status,
              children: [],
            });
          }
        }

        companyNode.children.push(gmNode);
      }

      // Unassigned divisions under branch
      const unassignedDivs = branchDivs.filter((d) => !d.generalManager);
      for (const div of unassignedDivs) {
        const divNodeId = `div:${div._id}`;
        const divEmps = employees.filter((e) => String(e.division?._id || e.division) === String(div._id));
        const divPositions = positions.filter((p) => String(p.division?._id || p.division) === String(div._id));
        const empRoots = vacantOnly ? [] : buildEmpSubtree(divEmps, divNodeId);
        const posNodes = buildPositionNodes(divPositions, employees, divNodeId);
        companyNode.children.push({
          id: divNodeId,
          entityId: String(div._id),
          nodeType: 'DIVISION',
          name: `${div.divisionName} (${branch.name})`,
          code: div.divisionId,
          designation: div.divisionCode,
          assignedEmployees: [],
          parentNodeId: companyNode.id,
          branchId: String(branch._id),
          divisionId: String(div._id),
          generalManagerId: '',
          reportingManagerId: null,
          approvedHeadcount: divPositions.reduce((s, p) => s + (p.approvedHeadcount || 1), 0),
          filledHeadcount: divEmps.length,
          status: div.status,
          children: [...empRoots, ...posNodes],
        });
      }
    }

    res.json({
      success: true,
      data: {
        tree: companyNode,
        employees,
        positions,
        divisions,
        branches,
      },
    });
  } catch (e) {
    next(e);
  }
});

// POST /organization/tree/reassign — Drag & drop / Move node with full validation & history
router.post('/organization/tree/reassign', requireAuth, allow('ADMIN', 'GENERAL_MANAGER'), async (req, res, next) => {
  try {
    const { sourceType, sourceId, targetType, targetId, reportingType, allowCrossDivision, reason } = req.body;
    if (!sourceType || !sourceId || !targetType || !targetId) {
      return res.status(400).json({ success: false, message: 'sourceType, sourceId, targetType, targetId are required' });
    }

    if (sourceType === 'EMPLOYEE') {
      const emp = await Employee.findById(sourceId);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });

      if (targetType === 'POSITION') {
        const pos = await Position.findById(targetId);
        if (!pos || pos.status === 'INACTIVE') {
          return res.status(400).json({ success: false, message: 'Target position unavailable' });
        }
        const activeCount = await Employee.countDocuments({
          position: pos._id,
          status: { $in: ['ACTIVE', 'ON_LEAVE'] },
          _id: { $ne: emp._id },
        });
        if (activeCount >= (pos.approvedHeadcount || 1)) {
          return res.status(400).json({ success: false, message: 'Target position has no vacant seats' });
        }

        const prevPos = emp.position;
        emp.position = pos._id;
        emp.branch = pos.branch;
        if (pos.division) emp.division = pos.division;
        if (pos.generalManager) emp.generalManager = pos.generalManager;
        await emp.save();

        if (prevPos && String(prevPos) !== String(pos._id)) {
          const oldP = await Position.findById(prevPos);
          if (oldP) {
            const oldFilled = await Employee.countDocuments({ position: oldP._id, status: { $in: ['ACTIVE', 'ON_LEAVE'] } });
            oldP.filledHeadcount = oldFilled;
            oldP.status = oldFilled >= (oldP.approvedHeadcount || 1) ? 'FILLED' : 'VACANT';
            await oldP.save();
          }
        }
        pos.filledHeadcount = activeCount + 1;
        pos.assignedEmployee = emp._id;
        pos.status = activeCount + 1 >= (pos.approvedHeadcount || 1) ? 'FILLED' : 'VACANT';
        await pos.save();

        await Promise.all([
          PositionHistory.create({
            position: pos._id,
            action: 'EMPLOYEE_ASSIGNED',
            after: { employeeId: emp.employeeId, employeeName: emp.name },
            changedBy: req.user._id,
            remarks: reason || `Moved via Visual Tree`,
          }),
          EmployeeHistory.create({
            employee: emp._id,
            action: 'POSITION_ASSIGNED',
            before: { position: prevPos },
            after: { position: pos._id },
            changedBy: req.user._id,
            branch: emp.branch,
            reason: reason || `Assigned to ${pos.positionId} via Visual Tree`,
          }),
        ]);
        return res.json({ success: true, data: emp });
      }

      if (targetType === 'GM' || targetType === 'EMPLOYEE') {
        if (String(sourceId) === String(targetId)) {
          return res.status(400).json({ success: false, message: 'Employee cannot report to themselves' });
        }
        const mgr = await Employee.findById(targetId);
        if (!mgr) return res.status(404).json({ success: false, message: 'Target manager not found' });

        // Circular check
        let cursor = mgr.reportingTo;
        const seen = new Set([String(emp._id), String(mgr._id)]);
        while (cursor) {
          if (seen.has(String(cursor))) {
            return res.status(400).json({ success: false, message: 'Circular reporting relationship is not allowed' });
          }
          seen.add(String(cursor));
          const nextMgr = await Employee.findById(cursor).select('reportingTo');
          cursor = nextMgr?.reportingTo || null;
        }

        const nextType = reportingType || (targetType === 'GM' && emp.designation !== 'MANAGER' ? 'DIRECT_GM' : 'STANDARD');
        const check = validateReportingRule(emp.designation, mgr, emp.division, Boolean(allowCrossDivision), nextType);
        if (!check.valid) return res.status(400).json({ success: false, message: check.message });

        const prevMgr = emp.reportingTo;
        const prevType = emp.reportingType || 'STANDARD';
        emp.reportingTo = mgr._id;
        emp.reportingType = nextType;
        if (nextType === 'DIRECT_GM') emp.generalManager = mgr._id;
        await emp.save();

        const hist = {
          employee: emp._id,
          action: 'MANAGER_CHANGE',
          before: { reportingType: prevType, reportingTo: prevMgr },
          after: { reportingType: nextType, reportingTo: mgr._id },
          changedBy: req.user._id,
          branch: emp.branch,
          reason: reason || 'Reassigned via Visual Tree Builder',
        };
        await Promise.all([EmployeeHistory.create(hist), ReportingHistory.create(hist)]);
        return res.json({ success: true, data: emp });
      }
    }

    if (sourceType === 'POSITION' && targetType === 'POSITION') {
      if (String(sourceId) === String(targetId)) {
        return res.status(400).json({ success: false, message: 'Position cannot report to itself' });
      }
      const pos = await Position.findByIdAndUpdate(sourceId, { reportsToPosition: targetId }, { new: true });
      if (!pos) return res.status(404).json({ success: false, message: 'Position not found' });
      await PositionHistory.create({
        position: pos._id,
        action: 'POSITION_UPDATED',
        after: { reportsToPosition: targetId },
        changedBy: req.user._id,
        remarks: reason || 'Parent position updated via Visual Tree',
      });
      return res.json({ success: true, data: pos });
    }

    res.status(400).json({ success: false, message: 'Unsupported node move combination' });
  } catch (e) {
    next(e);
  }
});

// Global Employee History & Activity Logs
router.get('/history', requireAuth, async (req, res, next) => {
  try {
    const f = req.user.role === 'ADMIN' ? {} : { branch: req.user.branch?._id || null };
    if (req.user.role === 'ADMIN' && req.query.branchId) f.branch = req.query.branchId;
    const logs = await EmployeeHistory.find(f)
      .populate('employee', 'employeeId name designation')
      .populate('branch', 'name code')
      .populate('changedBy', 'email role')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ success: true, data: logs });
  } catch (e) {
    next(e);
  }
});

router.get('/activity-logs', requireAuth, allow('ADMIN', 'GENERAL_MANAGER'), async (req, res, next) => {
  try {
    const logs = await ActivityLog.find().populate('actor', 'email role').sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, data: logs });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
