const fs = require('fs');
const path = require('path');
const db = require('../db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
  await db.query(sql);
  console.log('Schema is up to date');
  await db.pool.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
