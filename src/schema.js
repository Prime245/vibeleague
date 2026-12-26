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
    avatar TEXT DEFAULT '', photo_scope TEXT DEFAULT 'League',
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
    deadline TEXT NOT NULL,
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
    cover INTEGER DEFAULT 0, starts TEXT NOT NULL,
    deadline TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS CHALLENGE_ENTRY (
    entry_id TEXT PRIMARY KEY,
    challenge_id TEXT NOT NULL REFERENCES CHALLENGE(challenge_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    outfit_id TEXT REFERENCES OUTFIT(outfit_id) ON DELETE SET NULL,
    look TEXT DEFAULT '', proof_url TEXT DEFAULT '',
    activity_log TEXT DEFAULT '',
    caption TEXT DEFAULT '',
    status TEXT DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED', 'ACCEPTED', 'FLAGGED', 'REMOVED')),
    pts INTEGER DEFAULT 0,
    is_reported INTEGER DEFAULT 0,
    ai_authenticity_label TEXT DEFAULT 'SUSPICIOUS' CHECK(ai_authenticity_label IN ('REAL', 'FAKE', 'SUSPICIOUS')),
    ai_authenticity_score REAL DEFAULT 0,
    ai_model_used TEXT DEFAULT 'Manual review',
    submitted_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(challenge_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS RATING (
    rating_id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES CHALLENGE_ENTRY(entry_id) ON DELETE CASCADE,
    voter_id TEXT NOT NULL REFERENCES USER_PROFILE(user_id) ON DELETE CASCADE,
    score_value INTEGER DEFAULT 1 CHECK(score_value BETWEEN 1 AND 5),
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
    user_id TEXT REFERENCES USER_PROFILE(user_id) ON DELETE SET NULL,
    week_no INTEGER NOT NULL,
    completed_cnt INTEGER DEFAULT 0,
    base_points INTEGER DEFAULT 0,
    bonus_points INTEGER DEFAULT 0,
    total_points INTEGER DEFAULT 0,
    display_name TEXT, final_rank INTEGER NOT NULL,
    archived_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
];
module.exports = [
  ...SCHEMA_STATEMENTS,
  "CREATE UNIQUE INDEX IF NOT EXISTS archive_once ON weekly_standing_archive(league_id,week_no,user_id)",
  "CREATE INDEX IF NOT EXISTS round_lookup ON challenge(league_id,week_no)",
  "CREATE TABLE IF NOT EXISTS settings (id int PRIMARY KEY, signup int DEFAULT 1, notice TEXT DEFAULT '')",
  "INSERT INTO settings(id) VALUES (1) ON CONFLICT DO NOTHING",
];
