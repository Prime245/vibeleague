const schema = require("./schema");
const pg = !!process.env.DATABASE_URL;
let db, pool;
async function all(sql, ...params) {
  if (pg) {
    let i = 0;
    return (
      await db.query(
        sql.replace(/\?/g, () => "$" + ++i),
        params,
      )
    ).rows;
  }
  return db.prepare(sql).all(...params);
}
async function one(...args) {
  return (await all(...args))[0];
}
async function insert(table, data) {
  return one(
    "INSERT INTO " +
      table +
      " (" +
      Object.keys(data).join() +
      ") VALUES (" +
      Object.keys(data)
        .map(() => "?")
        .join() +
      ") RETURNING *",
    ...Object.values(data),
  );
}
// Serialize transactions on the single connection so a reset and a vote cannot overlap.
let tail = Promise.resolve();
function tx(work) {
  const run = tail.then(async () => {
    if (pg) db = await pool.connect();
    let discard = false;
    try {
      // Serialize this app's transactions across concurrent Vercel instances,
      // including weekly rollover and the writes it locks.
      if (pg)
        await db.query(
          "BEGIN; SET LOCAL search_path TO vibeleague4; SELECT pg_advisory_xact_lock(241792,241894)",
        );
      else await all("BEGIN IMMEDIATE");
      const result = await work();
      await all("COMMIT");
      return result;
    } catch (e) {
      try {
        await all("ROLLBACK");
      } catch {
        discard = true;
      }
      throw e;
    } finally {
      if (pg) {
        db.release(discard);
        db = null;
      }
    }
  });
  tail = run.catch(() => {});
  return run;
}
async function init() {
  if (pg) {
    pool = new (require("pg").Pool)({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
    pool.on("error", (e) =>
      console.warn("Idle database connection closed", e.code),
    );
  } else {
    db = new (require("node:sqlite").DatabaseSync)(
      process.env.DB_FILE || "league.sqlite",
    );
    db.exec("PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;");
  }
  await tx(async () => {
    if (pg) {
      if (
        await one(
          "SELECT 1 WHERE to_regclass('vibeleague4.schema_v1_ready') IS NOT NULL",
        )
      )
        return;
      await db.query(
        "CREATE SCHEMA IF NOT EXISTS vibeleague4; SET LOCAL search_path TO vibeleague4;" +
          schema.join(";"),
      );
      await protectRatings();
      await all(
        "CREATE TABLE IF NOT EXISTS schema_v1_ready (version INTEGER PRIMARY KEY)",
      );
      return;
    }
    for (let sql of schema) await all(sql);
    await protectRatings();
  });
}
module.exports = {
  init,
  one,
  all,
  insert,
  tx,
  pg,
  id: () => crypto.randomUUID(),
};
async function protectRatings() {
  // The API checks eligibility; these constraints also protect direct writes.
  if (pg) {
    await all(`CREATE OR REPLACE FUNCTION check_rating() RETURNS trigger AS $$
 BEGIN
 IF EXISTS(SELECT 1 FROM challenge_entry WHERE entry_id=NEW.entry_id AND user_id=NEW.voter_id)
 THEN RAISE EXCEPTION 'Self vote'; END IF;
 RETURN NEW;
 END; $$ LANGUAGE plpgsql`);
    await all("DROP TRIGGER IF EXISTS guard_self_vote ON rating");
    await all(
      "CREATE TRIGGER guard_self_vote BEFORE INSERT OR UPDATE ON rating FOR EACH ROW EXECUTE FUNCTION check_rating()",
    );
  } else
    for (const op of ["INSERT", "UPDATE"]) {
      await all(`CREATE TRIGGER IF NOT EXISTS guard_vote_${op} BEFORE ${op} ON rating
 WHEN EXISTS(SELECT 1 FROM challenge_entry WHERE entry_id=NEW.entry_id AND user_id=NEW.voter_id)
 BEGIN SELECT RAISE(ABORT,'Self vote'); END`);
    }
}
