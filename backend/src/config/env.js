const path = require('path');

// Load environment variables from backend/.env, root .env, or current working directory
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });
require('dotenv').config({ path: path.join(process.cwd(), '.env') });

function requireEnv(name) {
  const val = process.env[name];
  if (!val || !String(val).trim()) {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
      `Configure ${name} in .env or the host environment before starting the server.`
    );
  }
  return String(val).trim();
}

function loadAndValidateEnv() {
  const JWT_SECRET = requireEnv('JWT_SECRET');
  const TEAM_JWT_SECRET = requireEnv('TEAM_JWT_SECRET');

  return {
    NODE_ENV: process.env.NODE_ENV || 'development',
    PORT: Number(process.env.PORT || 5000),
    MONGO_URL: process.env.MONGO_URL || '',
    MONGODB_URI: process.env.MONGODB_URI || process.env.MONGO_URL || '',
    DB_NAME: process.env.DB_NAME || 'astittva_invoice_db',
    TEAM_DB_NAME: process.env.TEAM_DB_NAME || 'astittva_team_management',
    TEST_DB_NAME: process.env.TEST_DB_NAME || 'astittva_invoice_test_db',
    JWT_SECRET,
    TEAM_JWT_SECRET,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
    ADMIN_EMAIL: (process.env.ADMIN_EMAIL || 'admin@astittva.com').toLowerCase(),
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
    ADMIN_NAME: process.env.ADMIN_NAME || 'ASTITTVA Admin',
  };
}

const env = loadAndValidateEnv();

module.exports = {
  ...env,
  requireEnv,
  loadAndValidateEnv,
};
