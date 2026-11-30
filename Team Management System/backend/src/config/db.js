const mongoose = require('mongoose');
const path = require('path');

// Centralized .env loading: load from master root .env, backend .env, or local .env
require('dotenv').config({ path: path.join(__dirname, '../../../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config();

module.exports = async function connectDB() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URL;
  if (!uri) throw new Error('MONGODB_URI or MONGO_URL must be configured in .env');

  const teamDbName = process.env.TEAM_DB_NAME || 'astittva_team_management';

  await mongoose.connect(uri, {
    dbName: teamDbName,
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000
  });

  console.log(`[MongoDB/Team] Connected successfully to Atlas database: "${mongoose.connection.name}"`);
};
