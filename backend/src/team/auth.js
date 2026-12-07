const jwt = require('jsonwebtoken');
const { User } = require('./models');
const { JWT_SECRET, TEAM_JWT_SECRET } = require('../config/env');

async function requireAuth(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    let decoded = null;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (e1) {
      try {
        decoded = jwt.verify(token, TEAM_JWT_SECRET);
      } catch (e2) {
        return res.status(401).json({ success: false, message: 'Invalid or expired session' });
      }
    }

    let u = null;
    if (decoded.sub && decoded.sub.length === 24) {
      u = await User.findById(decoded.sub).populate('branch').select('-passwordHash').catch(() => null);
    }
    if (!u && decoded.email) {
      u = await User.findOne({ email: String(decoded.email).toLowerCase() }).populate('branch').select('-passwordHash').catch(() => null);
    }
    if (!u && (decoded.role === 'admin' || decoded.role === 'ADMIN')) {
      u = await User.findOne({ role: 'ADMIN' }).populate('branch').select('-passwordHash').catch(() => null);
    }

    if (!u || !u.isActive) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    req.user = u;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session' });
  }
}

const allow = (...roles) => (req, res, next) => {
  if (req.user && (req.user.role === 'ADMIN' || roles.includes(req.user.role))) {
    next();
  } else {
    res.status(403).json({ success: false, message: 'Access denied' });
  }
};

module.exports = { requireAuth, allow };
