const app = require('./app');
const { initializeDatabase, query } = require('./config/database');
const { seedIfEmpty } = require('./seed');
const { archiveAndResetWeek } = require('./services/ScoringEngineService');
require('dotenv').config();

const PORT = process.env.PORT || 5000;

/**
 * Registers the Sunday 23:59 automated weekly scoring, tie-breaking,
 * and archive cron scheduler (UC-06, Figure 9, Figure 12).
 */
function startSundayCronScheduler() {
  let cron = null;
  try {
    cron = require('node-cron');
  } catch (_) {
    cron = null;
  }

  if (cron) {
    // Runs every Sunday at 23:59 ('59 23 * * 0')
    cron.schedule('59 23 * * 0', async () => {
      try {
        console.log('[Cron] Running Sunday 23:59 Weekly Leaderboard Scoring & Archive...');
        const activeLeagues = await query(`SELECT league_id FROM LEAGUE WHERE status = 'ACTIVE'`);
        for (const lg of activeLeagues) {
          await archiveAndResetWeek(lg.league_id);
        }
        console.log(`[Cron] Archived ${activeLeagues.length} active league(s).`);
      } catch (err) {
        console.error('[Cron Error]:', err.message);
      }
    });
    console.log('[Scheduler] Registered Sunday 23:59 weekly scoring cron job (59 23 * * 0).');
  }
}

async function startServer() {
  await initializeDatabase();
  const seedStatus = await seedIfEmpty();
  console.log(`[Seed] ${seedStatus.message}`);
  startSundayCronScheduler();

  const server = app.listen(PORT, () => {
    console.log(`========================================================================`);
    console.log(` VibeLeague Backend API (Deliverable 3 - CS-301L | BSCS 5B)`);
    console.log(` Team: Muhammad Asad Hayat Awan (241792) & Affan Tarar (241894)`);
    console.log(` Server listening at: http://localhost:${PORT}`);
    console.log(` Health & Endpoint Map: http://localhost:${PORT}/api/health`);
    console.log(`========================================================================`);
  });
  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start VibeLeague server:', err);
    process.exit(1);
  });
}

module.exports = { startServer };
