// Exercise the real Sunday reset path without changing the machine clock.
process.env.DATABASE_URL = "";
process.env.DB_FILE = ":memory:";
const assert = require("node:assert/strict");
const { init, tx, one, all } = require("../src/db");
const { board, reset } = require("../src/score");
const { assist, weather } = require("../src/integrations");
async function run() {
  await init();
  await tx(require("../src/seed"));
  const current = () =>
    one("SELECT * FROM league WHERE league_id=?", "capital");
  const standings = await board(await current());
  assert.deepEqual(
    standings.map((r) => r.total_points),
    [36, 30, 25, 25, 20],
  );
  assert.deepEqual(
    standings.map((r) => r.final_rank),
    [1, 2, 3, 3, 5],
  );
  await assert.rejects(
    all(
      "INSERT INTO rating(rating_id,entry_id,voter_id) VALUES('bad','e12','u2')",
    ),
  );
  await all("UPDATE league SET deadline='2000-01-01T00:00:00.000Z'");
  await tx(reset);
  await tx(reset);
  const l = await current();
  assert.equal(l.current_week_no, 9);
  assert.equal(
    (
      await one(
        "SELECT count(*) n FROM weekly_standing_archive WHERE week_no=8",
      )
    ).n,
    5,
  );
  assert.equal((await board(l))[0].total_points, 0);
  assert.equal(
    (await one("SELECT count(*) n FROM challenge WHERE status='ARCHIVED'")).n,
    4,
  );
  console.log(
    "PASS • self-vote DB guard, tied ranks, archive once, fresh round",
  );
  // Contract checks use controlled HTTP responses. No external bills or secrets.
  const original = global.fetch;
  try {
    process.env.AI_API_KEY = "mock";
    global.fetch = async (url, options) => {
      if (url.includes("geocoding"))
        return Response.json({
          results: [
            { latitude: 1, longitude: 2, name: "Lahore", country: "Pakistan" },
          ],
        });
      if (url.includes("forecast"))
        return Response.json({
          current: { temperature_2m: 12, weather_code: 61 },
        });
      const style = JSON.parse(options.body).messages[0].content.includes(
        "styling",
      );
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify(
                style
                  ? { tip: "Try blue." }
                  : { title: "Run", completion_rules: "One mile" },
              ),
            },
          },
        ],
      });
    };
    assert.equal((await weather("Lahore")).tag, "RAINY");
    assert.equal((await assist("FITNESS")).title, "Run");
    assert.equal((await assist(null, [{ name: "Shoes" }])).tip, "Try blue.");
    global.fetch = async () => {
      throw Error("offline");
    };
    assert.equal((await weather("Other city")).offline, true);
    assert.match((await assist("OUTFIT")).source, /Local suggestion/);
    console.log(
      "PASS • weather, AI draft, styling and offline response contracts",
    );
  } finally {
    global.fetch = original;
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
