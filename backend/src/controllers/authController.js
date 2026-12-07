const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { getUsersCollection } = require('../config/db');
const { JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = require('../config/env');

async function login(req, res) {
  try {
    const inputIdentifier = req.body.email || req.body.username;
    const { password } = req.body;
    if (!inputIdentifier || !password) {
      return res.status(400).json({ success: false, error: 'Email/Username and password are required.' });
    }

    const normalizedInput = inputIdentifier.trim().toLowerCase();
    const adminEmail = ADMIN_EMAIL;
    const adminPassword = ADMIN_PASSWORD;

    let isValid = false;
    let userRole = 'admin';
    let userName = ADMIN_NAME;
    let userEmail = adminEmail;

    // Check database if collection is accessible
    try {
      const users = getUsersCollection();
      const user = await users.findOne({ 
        $or: [
          { email: normalizedInput },
          { name: { $regex: new RegExp(`^${normalizedInput}$`, 'i') } }
        ] 
      });

      if (user) {
        userName = user.name || userName;
        userRole = user.role || 'admin';
        userEmail = user.email || userEmail;
        if (user.password) {
          isValid = await bcrypt.compare(password, user.password).catch(() => false);
        }
      }
    } catch (dbErr) {
      // Continue to check environment single-user credentials
    }

    // Direct match against single user admin credentials
    const isSingleUserMatch = (
      normalizedInput === adminEmail || 
      normalizedInput === 'admin' || 
      normalizedInput === 'admin@astittva.in' ||
      normalizedInput === 'admin@astittva.com' ||
      normalizedInput === 'admin@astitva.com' ||
      normalizedInput === 'astittva'
    );

    if (!isValid && isSingleUserMatch) {
      // TODO(Phase 4): Remove plaintext password fallback once confirmed no live users depend on it
      if (Boolean(adminPassword) && password === adminPassword) {
        isValid = true;
        userRole = 'admin';
        userName = ADMIN_NAME;
        userEmail = adminEmail;
      }
    }

    if (!isValid) {
      return res.status(401).json({ success: false, error: 'Invalid username/email or password.' });
    }

    const payload = {
      sub: '6b0abfd9862c0fab3ed2ae47',
      email: userEmail,
      name: userName,
      role: userRole
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      success: true,
      token,
      user: payload
    });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ success: false, error: 'Internal server error during login.' });
  }
}

async function getMe(req, res) {
  if (req.user) {
    res.json({ success: true, user: req.user });
  } else {
    res.status(401).json({ success: false, error: 'Not authenticated.' });
  }
}

module.exports = {
  login,
  getMe
};
