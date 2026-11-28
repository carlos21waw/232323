import { deploySlashCommands } from './bot/deploy-commands.js';

const dryRun = process.argv.includes('--dry-run');
deploySlashCommands({ dryRun })
  .then((res) => {
    if (!res.ok) {
      console.error('Command deployment failed:', res.error || res.report?.failed);
      process.exit(1);
    }
    console.log(`WVRP Slash Command Deployment: loaded=${res.report.loaded.length}, deployed=${res.deployedCount}, dryRun=${Boolean(res.dryRun)}`);
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
