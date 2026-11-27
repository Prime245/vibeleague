const fs = require('fs');
const path = require('path');
require('dotenv').config();

let Pool = null;
try {
  ({ Pool } = require('pg'));
} catch (_) {
  Pool = null;
}

const DATABASE_URL = process.env.DATABASE_URL;
let pgPool = null;
let sqliteDb = null;
let activeDialect = 'postgres';

/**
 * Converts SQL with ? placeholders into PostgreSQL $1, $2, ... placeholders
 */
function toPgSql(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

function initLocalSqlite() {
  if (sqliteDb) return sqliteDb;
  const { DatabaseSync } = require('node:sqlite');
  const dbDir = path.resolve(__dirname, '../../database');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const dbPath = path.join(dbDir, 'vibeleague.sqlite');
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  return sqliteDb;
}

async function getConnectionInfo() {
  return {
    dialect: activeDialect,
    connectedTo: activeDialect === 'postgres' ? 'Neon Cloud PostgreSQL (neondb)' : 'Local SQLite3 Fallback (database/vibeleague.sqlite)',
    host: DATABASE_URL ? DATABASE_URL.split('@')[1]?.split('/')[0] : 'local'
  };
}

/**
 * Unified async query executor that runs on Neon PostgreSQL (primary)
 * and falls back to local SQLite only if PostgreSQL is unreachable.
 */
async function query(sql, params = []) {
  if (activeDialect === 'postgres' && pgPool) {
    const pgSql = toPgSql(sql);
    const res = await pgPool.query(pgSql, params);
    return res.rows;
  }
  const db = initLocalSqlite();
  const stmt = db.prepare(sql);
  const trimmed = sql.trim().toUpperCase();
  if (trimmed.startsWith('SELECT') || trimmed.includes('RETURNING')) {
    return stmt.all(...params);
  }
  stmt.run(...params);
  return [];
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function execute(sql, params = []) {
  if (activeDialect === 'postgres' && pgPool) {
    const pgSql = toPgSql(sql);
    const res = await pgPool.query(pgSql, params);
    return { rowCount: res.rowCount, rows: res.rows };
  }
  const db = initLocalSqlite();
  const stmt = db.prepare(sql);
  const info = stmt.run(...params);
  return { rowCount: info.changes, rows: [] };
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS USER_PROFILE (
    user_id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    bio TEXT DEFAULT '',
    city TEXT DEFAULT 'Islamabad',
    interests TEXT DEFAULT '["fitness","streetwear","running","layering"]',
    preferences TEXT DEFAULT '{}',
    privacy_level TEXT DEFAULT 'PRIVATE' CHECK(privacy_level IN ('PRIVATE', 'FRIENDS_ONLY', 'PUBLIC')),
    role TEXT DEFAULT 'MEMBER' CHECK(role IN ('MEMBER', 'ADMIN')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS FRIEND_CONNECTION (
    friendship_id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    addressee_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    status TEXT DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'ACCEPTED', 'REMOVED')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(requester_id, addressee_id)
  )`,
  `CREATE TABLE IF NOT EXISTS LEAGUE (
    league_id TEXT PRIMARY KEY,
    organizer_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    is_private INTEGER DEFAULT 1,
    reset_day TEXT DEFAULT 'SUN_2359',
    status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'CLOSED')),
    current_week_no INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS MEMBERSHIP (
    membership_id TEXT PRIMARY KEY,
    league_id TEXT NOT NULL REFERENCES LEAGUE(league_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    role TEXT DEFAULT 'MEMBER' CHECK(role IN ('ORGANIZER', 'MEMBER')),
    status TEXT DEFAULT 'INVITED' CHECK(status IN ('INVITED', 'ACTIVE', 'DECLINED', 'LEFT')),
    joined_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(league_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS CLOTHING_ITEM (
    item_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('TOP', 'BOTTOM', 'SHOES', 'OUTERWEAR', 'ACCESSORY')),
    color TEXT DEFAULT '',
    weather_tag TEXT NOT NULL CHECK(weather_tag IN ('WARM', 'COOL', 'COLD', 'RAINY', 'ALL_WEATHER')),
    image_url TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS OUTFIT (
    outfit_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    caption TEXT DEFAULT '',
    ai_feedback TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS OUTFIT_ITEM (
    outfit_id TEXT NOT NULL REFERENCES OUTFIT(outfit_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES CLOTHING_ITEM(item_id) ON DELETE CASCADE,
    PRIMARY KEY (outfit_id, item_id)
  )`,
  `CREATE TABLE IF NOT EXISTS CHALLENGE (
    challenge_id TEXT PRIMARY KEY,
    league_id TEXT NOT NULL REFERENCES LEAGUE(league_id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('FITNESS', 'OUTFIT')),
    completion_rules TEXT NOT NULL,
    base_points INTEGER DEFAULT 10,
    week_no INTEGER DEFAULT 1,
    status TEXT DEFAULT 'DRAFT' CHECK(status IN ('DRAFT', 'ACTIVE', 'LOCKED', 'ARCHIVED')),
    deadline TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS CHALLENGE_ENTRY (
    entry_id TEXT PRIMARY KEY,
    challenge_id TEXT NOT NULL REFERENCES CHALLENGE(challenge_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    outfit_id TEXT REFERENCES OUTFIT(outfit_id) ON DELETE SET NULL,
    proof_url TEXT DEFAULT '',
    activity_log TEXT DEFAULT '',
    caption TEXT DEFAULT '',
    status TEXT DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED', 'ACCEPTED', 'FLAGGED', 'REMOVED')),
    pts INTEGER DEFAULT 0,
    is_reported INTEGER DEFAULT 0,
    ai_authenticity_label TEXT DEFAULT 'REAL' CHECK(ai_authenticity_label IN ('REAL', 'FAKE', 'SUSPICIOUS')),
    ai_authenticity_score REAL DEFAULT 0.96,
    ai_model_used TEXT DEFAULT 'pretrained-vit-authentic-proof-v2',
    submitted_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(challenge_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS RATING (
    rating_id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES CHALLENGE_ENTRY(entry_id) ON DELETE CASCADE,
    voter_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    score_value INTEGER DEFAULT 1 CHECK(score_value = 1),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(entry_id, voter_id)
  )`,
  `CREATE TABLE IF NOT EXISTS COMMENT (
    comment_id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES CHALLENGE_ENTRY(entry_id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_reported INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS WEEKLY_STANDING_ARCHIVE (
    standing_id TEXT PRIMARY KEY,
    league_id TEXT NOT NULL REFERENCES LEAGUE(league_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    week_no INTEGER NOT NULL,
    completed_cnt INTEGER DEFAULT 0,
    base_points INTEGER DEFAULT 0,
    bonus_points INTEGER DEFAULT 0,
    total_points INTEGER DEFAULT 0,
    final_rank INTEGER NOT NULL,
    archived_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`
];

async function initializeDatabase() {
  if (Pool && DATABASE_URL && process.env.DB_DIALECT !== 'sqlite') {
    try {
      pgPool = new Pool({
        connectionString: DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 8000
      });
      await pgPool.query('SELECT 1');
      activeDialect = 'postgres';
      for (const stmt of SCHEMA_STATEMENTS) {
        await pgPool.query(stmt);
      }
      // Also synchronize local SQLite mirror for offline verification
      const local = initLocalSqlite();
      for (const stmt of SCHEMA_STATEMENTS) {
        local.exec(stmt);
      }
      console.log('[DB] Connected to Live Neon PostgreSQL (neondb) & initialized 3NF schema.');
      return;
    } catch (err) {
      console.warn(`[DB] Neon PostgreSQL unreachable (${err.message}). Activating 3NF SQLite mirror so API stays live.`);
    }
  }

  activeDialect = 'sqlite';
  const local = initLocalSqlite();
  for (const stmt of SCHEMA_STATEMENTS) {
    local.exec(stmt);
  }
  console.log('[DB] Connected to 3NF SQLite database engine.');
}

module.exports = {
  query,
  queryOne,
  execute,
  initializeDatabase,
  getConnectionInfo
};
