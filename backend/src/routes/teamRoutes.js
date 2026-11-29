const express = require('express');
const { Employee, Division } = require('../team/models');

const router = express.Router();

/**
 * GET /api/team/employees
 * Active employees lookup from the Team Management System
 * on the shared MongoDB Atlas cluster.
 */
router.get('/employees', async (req, res, next) => {
  try {
    const [employees, divisions] = await Promise.all([
      Employee.find({ status: { $in: ['ACTIVE', 'ON_LEAVE'] } })
        .select('employeeId name designation division branch monthlySalary annualCTC reportingTo')
        .sort({ employeeId: 1 })
        .lean(),
      Division.find({}).select('divisionName').lean(),
    ]);

    const divMap = new Map(divisions.map((d) => [String(d._id), d.divisionName]));
    const data = employees.map((e) => {
      const monthly = Number(e.monthlySalary) || 0;
      const annual = Number(e.annualCTC) || (monthly * 12);
      const halfYearly = monthly * 6;
      return {
        _id: String(e._id),
        employeeId: e.employeeId,
        name: e.name,
        designation: e.designation,
        divisionName: e.division ? divMap.get(String(e.division)) || '' : '',
        divisionId: e.division ? String(e.division) : '',
        monthlySalary: monthly,
        annualCTC: annual,
        halfYearlyCtc: halfYearly,
        reportingTo: e.reportingTo ? String(e.reportingTo) : null
      };
    });

    res.json({ success: true, employees: data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
