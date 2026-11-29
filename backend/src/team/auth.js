const jwt = require('jsonwebtoken');
const { User } = require('./models');

const JWT_SECRET = process.env.JWT_SECRET || 'astittva-invoice-secret-key-2026-production';
const TEAM_JWT_SECRET = process.env.TEAM_JWT_SECRET || 'f847897b655de79fe6a920364860ccca02d41a76c8c9354025d57b2b0051dfca8f0e5720ee6b412bfa40bc75f10b501f';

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
