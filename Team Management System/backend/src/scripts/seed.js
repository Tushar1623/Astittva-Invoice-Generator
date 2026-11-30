const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const { User, Branch, Department, Designation } = require('../models');

const DEFAULT_DESIGNATIONS = [
  { name: 'General Manager', code: 'GENERAL_MANAGER', hierarchyLevel: 1 },
  { name: 'Manager', code: 'MANAGER', hierarchyLevel: 2 },
  { name: 'Deputy Manager', code: 'DEPUTY_MANAGER', hierarchyLevel: 3 },
  { name: 'Sales Executive', code: 'SALES_EXECUTIVE', hierarchyLevel: 3 },
  { name: 'Telecaller', code: 'TELECALLER', hierarchyLevel: 4 },
];

(async () => {
  try {
    await connectDB();
    const email = (process.env.INITIAL_ADMIN_EMAIL || 'admin@astittva.com').toLowerCase();
    const password = process.env.INITIAL_ADMIN_PASSWORD;
    if (!password || password.length < 12) {
      throw Error('Set a new private INITIAL_ADMIN_PASSWORD of at least 12 characters');
    }

    let branch = await Branch.findOne({ code: 'KOL' });
    if (!branch) {
      branch = await Branch.create({ name: 'Kolkata', code: 'KOL', address: 'Kolkata HQ' });
    }

    let dept = await Department.findOne({ code: 'SALES' });
    if (!dept) {
      dept = await Department.create({ name: 'Sales & Marketing', code: 'SALES', branch: branch._id });
    }

    for (const d of DEFAULT_DESIGNATIONS) {
      await Designation.findOneAndUpdate(
        { code: d.code },
        { $setOnInsert: d },
        { upsert: true, new: true }
      );
    }

    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        email,
        passwordHash: await bcrypt.hash(password, Number(process.env.BCRYPT_ROUNDS || 12)),
        role: 'ADMIN',
        isActive: true,
      });
      console.log('Initial admin created:', email);
    } else {
      console.log('Admin already exists; password unchanged.');
    }

    console.log('Kolkata branch ready:', branch._id);
    await mongoose.disconnect();
    process.exit(0);
  } catch (e) {
    console.error('Seed failed:', e.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
})();
