const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const { User } = require('./models');
const { requireAuth } = require('./auth');
const employeesRouter = require('./routes/employees');
const positionsRouter = require('./routes/positions');
const divisionsRouter = require('./routes/divisions');
const orgRouter = require('./routes/org');

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '2mb' }));
app.use('/api/v1/auth/login', rateLimit({ windowMs: 900000, max: 20 }));

const r = express.Router();

r.get('/health', (req, res) => {
  res.json({
    success: true,
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

r.post('/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password required' });
    }

    const u = await User.findOne({ email }).select('+passwordHash').populate('branch');
    if (!u || !u.isActive || !(await bcrypt.compare(password, u.passwordHash))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    u.lastLoginAt = new Date();
    await u.save();

    const token = jwt.sign({ sub: u._id, role: u.role }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: u._id,
          email: u.email,
          role: u.role,
          branch: u.branch,
          employee: u.employee,
          canViewSalary: u.role === 'ADMIN' || Boolean(u.canViewSalary),
        },
      },
    });
  } catch (e) {
    next(e);
  }
});

r.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    success: true,
    data: {
      id: req.user._id,
      email: req.user.email,
      role: req.user.role,
      branch: req.user.branch,
      employee: req.user.employee,
      canViewSalary: req.user.role === 'ADMIN' || Boolean(req.user.canViewSalary),
    },
  });
});

r.use('/employees', employeesRouter);
r.use('/positions', positionsRouter);
r.use('/divisions', divisionsRouter);
r.use('/', orgRouter);

// Mount under both /api/v1 and /api for full compatibility
app.use('/api/v1', r);
app.use('/api', r);

app.use((err, req, res, _next) => {
  const code = err.code === 11000 ? 409 : err.name === 'ValidationError' ? 400 : 500;
  console.error('API error:', err.message);
  res.status(code).json({
    success: false,
    message: code === 500 ? 'Internal server error' : err.message,
  });
});

module.exports = app;
