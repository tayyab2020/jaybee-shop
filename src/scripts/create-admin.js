// Usage: npm run create-admin -- email@example.com "Full Name"
// Prints a generated password (or set ADMIN_PASSWORD in the environment). Re-running for an
// existing email resets that admin's password.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');

(async () => {
  const [email, name = 'Admin'] = process.argv.slice(2);
  if (!email || !email.includes('@')) {
    console.error('Usage: npm run create-admin -- email@example.com "Full Name"');
    process.exit(1);
  }
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
  const hash = await bcrypt.hash(password, 12);
  await db.query(
    `INSERT INTO admins (email, name, password_hash) VALUES (lower($1), $2, $3)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name`,
    [email, name, hash]
  );
  console.log(`Admin ready: ${email.toLowerCase()}`);
  if (!process.env.ADMIN_PASSWORD) console.log(`Password: ${password}`);
  await db.pool.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
