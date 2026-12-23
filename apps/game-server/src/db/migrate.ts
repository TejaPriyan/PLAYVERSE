import { loadServerConfig } from '../config/env.js';
import { PlayverseDatabase } from './database.js';

const config = loadServerConfig();
const db = new PlayverseDatabase(config.sqliteDbPath, config.sessionSecret);
console.log(`[PLAYVERSE DB] Migrations verified and catalog seeded at ${config.sqliteDbPath}`);
db.close();
