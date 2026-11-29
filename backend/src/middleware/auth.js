const jwt = require('jsonwebtoken');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const JWT_SECRET = process.env.JWT_SECRET || 'astittva-invoice-secret-key-2026-production';
const TEAM_JWT_SECRET = process.env.TEAM_JWT_SECRET || 'f847897b655de79fe6a920364860ccca02d41a76c8c9354025d57b2b0051dfca8f0e5720ee6b412bfa40bc75f10b501f';

function verifyAnyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err1) {
    try {
      const decoded = jwt.verify(token, TEAM_JWT_SECRET);
      if (decoded && decoded.role) {
        decoded.role = String(decoded.role).toLowerCase();
      }
      return decoded;
    } catch (err2) {
      return null;
    }
  }
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.split(' ')[1];
  const decoded = verifyAnyToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, error: 'Invalid or expired token.' });
  }
  req.user = decoded;
  next();
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'ADMIN')) {
      next();
    } else {
      return res.status(403).json({ success: false, error: 'Administrator permission required.' });
    }
  });
}

// Optional auth: populates req.user if token present, continues even if not
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    const decoded = verifyAnyToken(token);
    if (decoded) {
      req.user = decoded;
    }
  }
  next();
}

module.exports = {
  requireAuth,
  requireAdmin,
  optionalAuth
};
