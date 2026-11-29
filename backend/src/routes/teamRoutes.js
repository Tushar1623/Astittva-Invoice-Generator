const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

/**
 * GET /api/team/employees
 * Read-only lookup of active employees from the Team Management System database
 * on the shared MongoDB Atlas cluster.
 */
router.get('/employees', async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database not connected' });
    }
    const teamDbName = process.env.TEAM_DB_NAME || 'astittva_team_management';
    const teamDb = mongoose.connection.client.db(teamDbName);

    const [employees, divisions] = await Promise.all([
      teamDb
        .collection('employees')
        .find({ status: { $in: ['ACTIVE', 'ON_LEAVE'] } })
        .project({ employeeId: 1, name: 1, designation: 1, division: 1, branch: 1 })
        .sort({ employeeId: 1 })
        .toArray(),
      teamDb
        .collection('divisions')
        .find({})
        .project({ divisionName: 1 })
        .toArray(),
    ]);

    const divMap = new Map(divisions.map((d) => [String(d._id), d.divisionName]));
    const data = employees.map((e) => ({
      _id: String(e._id),
      employeeId: e.employeeId,
      name: e.name,
      designation: e.designation,
      divisionName: e.division ? divMap.get(String(e.division)) || '' : '',
    }));

    res.json({ success: true, employees: data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
