const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
const { deadline } = require("../src/score");
const port = 11500 + Math.floor(Math.random() * 10000);
const server = spawn(process.execPath, ["src/server.js"], {
  env: {
    ...process.env,
    PORT: String(port),
    DATABASE_URL: "",
    VERCEL: "",
    CRON_SECRET: "local-test-cron",
    DB_FILE: ":memory:",
    AI_API_KEY: "",
    TLS_CERT_FILE: "",
    TLS_KEY_FILE: "",
    DEMO: "true",
    APP_HOST: "127.0.0.1",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let requests = 0;
const timings = [];
function client(token = "") {
  return async (path, method = "GET", body, status = 200) => {
    const start = performance.now();
    const res = await fetch("http://127.0.0.1:" + port + "/api/" + path, {
      method,
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    timings.push(performance.now() - start);
    assert.equal(
      res.status,
      status,
      method + " " + path + " " + (data.error || ""),
    );
    requests++;
    return data;
  };
}
async function run() {
  await Promise.race([
    new Promise((r) => server.stdout.once("data", r)),
    wait(60000, 0, { ref: false }),
  ]);
  const api = client(),
    password = "VibeLeague@2026";
  const login = async (login) =>
    client(
      (await api("profiles/auth/login", "POST", { login, password })).token,
    );
  const a = await login("asadhayat"),
    m = await login("affantarar"),
    g = await login("hariskhan");
  assert.equal(
    deadline(Date.parse("2026-12-27T18:58:59Z")),
    "2026-12-27T18:59:00.000Z",
  );
  assert.equal(
    deadline(Date.parse("2026-12-27T18:59:00Z")),
    "2027-01-03T18:59:00.000Z",
  );
  await api("home", "GET", undefined, 401);
  const cron = "http://127.0.0.1:" + port + "/api/cron/weekly";
  assert.equal((await fetch(cron)).status, 401);
  assert.equal(
    (
      await fetch(cron, {
        headers: { authorization: "Bearer local-test-cron" },
      })
    ).status,
    200,
  );
  await g("leagues/capital", "GET", undefined, 403);
  const dashboardStart = performance.now();
  await a("home");
  const dashboard = await a("leagues/capital");
  const dashboardMs = performance.now() - dashboardStart;
  assert.equal(new Set(dashboard.feed.map((e) => e.preview)).size, 12);
  assert.ok(
    dashboard.feed.every(
      (e) => e.preview && require("fs").existsSync("public" + e.preview),
    ),
  );
  console.log(
    "Dashboard and standings (local SQLite):",
    Math.round(dashboardMs),
    "ms",
  );
  await g("challenges/c1/entries", "GET", undefined, 403);
  await m("moderation", "GET", undefined, 403);
  await m("moderation/model-check", "POST", {}, 403);
  await g("media/entry/e01", "GET", undefined, 403);
  await m("media/item/u1-piece-0", "GET", undefined, 403);
  assert.equal((await a("media/entry/e01")).image, "/post01.webp");
  assert.equal((await a("media/item/u0-piece-0")).image, "/piece0.webp");
  const n = client(
    (
      await api("profiles/auth/register", "POST", {
        username: "newbie",
        password,
        email: "test@example.com",
        full_name: "Test Member",
        city: "Lahore",
      })
    ).token,
  );
  await n("profiles/me", "PUT", {
    full_name: "Member Two",
    city: "Lahore",
    preferences: "light",
    interests: "running",
    bio: "text",
    privacy_level: "PRIVATE",
    photo_scope: "Only me",
  });
  const uid = (await n("home")).me.user_id;
  await a("friends/invite", "POST", { user_id: uid });
  const f = (await n("home")).users.find((x) => x.user_id === "u0").link
    .friendship_id;
  await n("friends/" + f + "/accept", "PUT");
  console.log(
    "PASS • login, registration, privacy, membership guards, friendship",
  );
  const l =
    "leagues/" + (await a("leagues", "POST", { name: "Test" })).league_id;
  await a(l, "PUT", { name: "Test 2", description: "" });
  await a(l + "/members/invite", "POST", { user_id: uid });
  await n(l + "/members/join", "PUT", {});
  await a(l + "/members/" + uid, "PUT", { role: "ORGANIZER" });
  await a(l + "/members/" + uid, "PUT", { role: "MEMBER" });
  const rule = { type: "FITNESS", title: "Run", completion_rules: "Run 2 km" };
  const schedule = {
    ...rule,
    starts: new Date(Date.now() + 10000).toISOString(),
  };
  const temp = (await a(l + "/challenges", "POST", schedule)).challenge_id;
  await a(l + "/challenges/" + temp, "PUT", schedule);
  await a("challenges/" + temp, "DELETE");
  const c = (await a(l + "/challenges", "POST", rule)).challenge_id;
  await a(l + "/challenges/" + c, "PUT", rule, 403);
  const path = "challenges/" + c + "/entries";
  const { entry_id: e } = await n(path, "POST", { activity_log: "2 km" });
  await n(path + "/" + e, "PUT", { activity_log: "3 km" });
  await n("entries/" + e + "/review", "PUT", { accept: true }, 403);
  await a("entries/" + e + "/review", "PUT", { accept: true });
  assert.equal((await a(l)).board[0].total_points, 10);
  await n("entries/" + e, "DELETE");
  await a(l, "PUT", { close: true });
  assert.equal((await n(l)).history.length, 2);
  await n(path, "POST", { activity_log: "2 km" }, 403);
  await n(l + "/members/" + uid, "PUT", { remove: true });
  await a(l, "DELETE");
  console.log(
    "PASS • leagues, roles, scheduled challenges, lock, workout, archive",
  );
  const item = {
    name: "Hoodie",
    category: "TOP",
    color: "gray",
    weather_tag: "COOL",
  };
  const ids = [];
  for (const name of ["one", "two"])
    ids.push((await a("closet/items", "POST", { ...item, name })).id);
  await a("closet/items/" + ids[0], "PUT", item);
  const look = { title: "Test look", ids };
  const out = "closet/outfits/" + (await a("closet/outfits", "POST", look)).id;
  await a(out, "PUT", look);
  assert.ok((await a(out + "/ai-tips", "POST")).tip);
  assert.ok(
    (await a("leagues/capital/draft", "POST", { type: "OUTFIT" })).title,
  );
  await a(out, "DELETE");
  for (const i of ids) await a("closet/items/" + i, "DELETE");
  const vote = "entries/e12/ratings";
  await m(vote, "POST", { score: 4 }, 403);
  await a(vote, "POST", { score: 4 });
  await a(vote, "POST", { score: 4 }, 409);
  await a(vote, "PUT", { score: 5 });
  await a(vote, "DELETE");
  const comment =
    "comments/" +
    (await m("entries/e00/comments", "POST", { content: "Nice" })).comment_id;
  await m(comment, "PUT", { content: "Nice work" });
  await a(comment + "/report", "POST");
  assert.equal((await a("moderation")).comments.length, 1);
  await a("moderation/" + comment, "PUT", { remove: true });
  await m("entries/e00/report", "POST");
  await a("moderation/entries/e00", "PUT", { remove: false });
  await a("settings", "PUT", { notice: "Welcome", signup: true });
  await a("friends/" + f, "DELETE");
  await n("profiles/me", "DELETE", { password });
  console.log(
    "PASS • closet, outfits, tips, drafts, vote integrity, comments and moderation",
  );
  const image =
    "data:image/webp;base64," +
    require("fs").readFileSync("public/sport1.webp").toString("base64");
  const sub = "challenges/c1/entries";
  const { entry_id } = await a(sub, "POST", { outfit_id: "o0", image });
  let result;
  for (let i = 0; i < 35; i++) {
    await wait(1000);
    result = (await a(sub)).entries.find((e) => e.entry_id === entry_id);
    if (result.ai_model_used !== "Checking image") break;
  }
  assert.ok(result.ai_authenticity_score > 0);
  assert.equal(result.status, "SUBMITTED");
  timings.sort((a, b) => a - b);
  const p95 = timings[Math.ceil(timings.length * 0.95) - 1];
  console.log("API p95 (local SQLite):", Math.round(p95), "ms");
  console.log(
    "PASS • photo upload and ONNX inference, " + requests + " HTTP checks",
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.kill());
