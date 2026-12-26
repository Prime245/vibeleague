const schema = require("./schema");
const pg = !!process.env.DATABASE_URL;
let db;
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
    await all(pg ? "BEGIN" : "BEGIN IMMEDIATE");
    try {
      // Neon may assign a different connection on each transaction.
      if (pg) await all("SET LOCAL search_path TO vibeleague4");
      const result = await work();
      await all("COMMIT");
      return result;
    } catch (e) {
      await all("ROLLBACK");
      throw e;
    }
  });
  tail = run.catch(() => {});
  return run;
}
async function init() {
  if (pg) {
    db = new (require("pg").Client)({
      connectionString: process.env.DATABASE_URL,
    });
    await db.connect();
    await all("CREATE SCHEMA IF NOT EXISTS vibeleague4");
  } else {
    db = new (require("node:sqlite").DatabaseSync)(
      process.env.DB_FILE || "league.sqlite",
    );
    db.exec("PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;");
  }
  await tx(async () => {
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
