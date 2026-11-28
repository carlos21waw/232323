import { initializeDatabase, closeDatabase } from '../bot/database/index.js';
import { backupService } from '../bot/services/database/backupService.js';

async function run() {
  initializeDatabase();
  const res = await backupService.createBackup();
  console.log(JSON.stringify(res, null, 2));
  closeDatabase();
}

run().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
