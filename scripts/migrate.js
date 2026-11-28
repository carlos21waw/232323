import { initializeDatabase, closeDatabase } from '../bot/database/index.js';

const res = initializeDatabase();
console.log(`WVRP SQLite Migrations Complete: total=${res.total}, appliedNow=${res.appliedNow}`);
closeDatabase();
