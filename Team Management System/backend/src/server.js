const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const app = require('./app');
const connectDB = require('./config/db');

(async () => {
  try {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw Error('JWT_SECRET must be at least 32 characters');
    }
    await connectDB();
    const port = process.env.PORT || 5001;
    app.listen(port, () => console.log('Team Management API listening on', port));
  } catch (e) {
    console.error('Startup failed:', e.message);
    process.exit(1);
  }
})();
