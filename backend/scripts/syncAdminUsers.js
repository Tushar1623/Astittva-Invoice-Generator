const mongoose = require('../node_modules/mongoose');

(async () => {
  const uri = 'mongodb+srv://Astittva_invoice_team_management:Astittva%402026@cluster0.ose5cy0.mongodb.net/astittva_team_management?retryWrites=true&w=majority';
  const conn = await mongoose.createConnection(uri).asPromise();
  const existing = await conn.db.collection('users').findOne({ email: 'admin@astittva.com' });
  const hash = existing.passwordHash;
  
  await conn.db.collection('users').updateOne(
    { email: 'admin@astitva.com' },
    {
      $set: {
        email: 'admin@astitva.com',
        role: 'ADMIN',
        isActive: true,
        passwordHash: hash,
        branch: existing.branch,
        updatedAt: new Date()
      },
      $setOnInsert: {
        createdAt: new Date()
      }
    },
    { upsert: true }
  );
  console.log('✓ Synchronized admin@astitva.com into team management users');

  // Also in invoice db:
  const invUri = 'mongodb+srv://Astittva_invoice_team_management:Astittva%402026@cluster0.ose5cy0.mongodb.net/astittva_invoice_db?retryWrites=true&w=majority';
  const invConn = await mongoose.createConnection(invUri).asPromise();
  await invConn.db.collection('users').updateOne(
    { email: 'admin@astittva.com' },
    {
      $set: {
        email: 'admin@astittva.com',
        name: 'ASTITTVA Admin',
        role: 'admin',
        isActive: true,
        updatedAt: new Date()
      },
      $setOnInsert: {
        createdAt: new Date()
      }
    },
    { upsert: true }
  );
  console.log('✓ Synchronized admin@astittva.com into invoice users');

  await conn.close();
  await invConn.close();
})();
