import path from 'node:path';
import { backupService } from '../bot/services/database/backupService.js';
import { closeDatabase } from '../bot/database/index.js';

const arg = process.argv[2];
const confirm = process.argv.includes('--confirm');

function usage() {
  console.log('Usage: node scripts/restore.js <backup-path|latest> [--confirm]');
  const list = backupService.listBackups();
  if (list.length === 0) {
    console.log('No backups found in data/exports/.');
  } else {
    console.log('\nAvailable backups:');
    for (const item of list.slice(0, 10)) {
      console.log(` - ${item.fileName} (${item.sizeBytes} bytes)`);
    }
  }
}

if (!arg) {
  usage();
  process.exit(0);
}

let chosenPath = arg;
if (arg === 'latest') {
  const list = backupService.listBackups();
  if (list.length === 0) {
    console.error('No backups available to restore.');
    process.exit(1);
  }
  chosenPath = list[0].path;
} else if (!path.isAbsolute(arg) && !arg.includes('/')) {
  chosenPath = path.join(backupService.getBackupDir(), arg);
}

const verify = backupService.verifyBackupFile(chosenPath);
if (!verify.ok) {
  console.error(`Backup verification failed (${chosenPath}): ${verify.result}`);
  process.exit(1);
}

if (!confirm) {
  console.log(`Verified backup "${chosenPath}" (integrity=${verify.result}).`);
  console.log('Pass --confirm to overwrite the active database (a pre-restore safety backup will be kept).');
  process.exit(0);
}

closeDatabase();
const result = backupService.restoreBackup({ backupPath: chosenPath });
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exit(1);
