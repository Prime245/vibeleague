require("dotenv").config();
const express = require("express"),
  bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken"),
  sharp = require("sharp");
const { init, tx, one, all, id, insert, pg } = require("./db");
const { reset, deadline, board, archive } = require("./score");
const { weather, proof, assist } = require("./integrations");
const app = express(),
  api = express.Router();
const railway = !!process.env.RAILWAY_PROJECT_ID;
const hosted = !!(process.env.VERCEL || process.env.RENDER || railway);
const demo =
  !hosted &&
  (process.env.DEMO === "true" || (!pg && process.env.DEMO !== "false"));
const secret = process.env.JWT_SECRET || crypto.randomUUID();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "no-referrer");
  next();
});
if (!process.env.VERCEL) app.use(express.static("public"));
app.use("/api", express.json({ limit: "4mb" }), api);
function check(ok, msg = "Access denied", status = 403) {
  if (!ok) throw Object.assign(Error(msg), { status });
}
function field(v, max = 80, optional = false) {
  check(
    typeof v === "string" && (optional || v.trim()) && v.trim().length <= max,
    "Enter a valid value (up to " + max + " characters).",
    400,
  );
  return v.trim();
}
// Keep lists of uploaded photos below the serverless response limit.
// The browser retrieves large photos separately with the same bearer token.
function splitMedia(rows, field, key, type) {
  if (rows.reduce((size, row) => size + (row[field]?.length || 0), 0) < 3000000)
    return;
  for (const row of rows) {
    if (!row[field]?.startsWith("data:image/")) continue;
    row[field] = "";
    row.mediaPath = "media/" + type + "/" + row[key];
  }
}
function choice(v, list) {
  check(list.includes(v), "Invalid option", 400);
  return v;
}
const now = () => new Date().toISOString();
const own = (row, u) => check(row?.user_id === u);
const role = (l) => check(l.role === "ORGANIZER", "Organizers only");
const active = (l) => check(l.status === "ACTIVE", "League closed");
const live = (c) =>
  check(
    c.status === "ACTIVE" && c.starts <= now() && c.deadline > now(),
    "Round is locked",
  );
const admin = (me) => check(me.role === "ADMIN");
const person = "user_id,full_name,username,avatar,bio,interests,privacy_level";
async function friend(u, v) {
  return one(
    "SELECT * FROM friend_connection WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)",
    u,
    v,
    v,
    u,
  );
}
async function league(u, l) {
  const row = await one(
    "SELECT l.*,m.role FROM league l JOIN membership m ON m.league_id=l.league_id WHERE l.league_id=? AND m.user_id=? AND m.status='ACTIVE'",
    l,
    u,
  );
  check(row, "Private league");
  return row;
}
async function challenge(u, cid) {
  const c = await one("SELECT * FROM challenge WHERE challenge_id=?", cid);
  check(c);
  const l = await league(u, c.league_id);
  return { l, c };
}
async function entry(u, eid) {
  const e = await one("SELECT * FROM challenge_entry WHERE entry_id=?", eid);
  check(e);
  const { l, c } = await challenge(u, e.challenge_id);
  live(c);
  return { e, l, c };
}
async function photo(v) {
  if (!v) return "";
  check(
    /^data:image\/(jpeg|png|webp);base64,/.test(v),
    "Upload a JPEG, PNG or WebP",
    400,
  );
  try {
    const bytes = await sharp(Buffer.from(v.split(",")[1], "base64"), {
      limitInputPixels: 16000000,
    })
      .rotate()
      .resize({
        width: 1200,
        height: 1200,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 83 })
      .toBuffer();
    return "data:image/jpeg;base64," + bytes.toString("base64");
  } catch {
    check(false, "Unreadable or oversized image", 400);
  }
}
const route = (method, path, work, open = false) =>
  api[method](path, async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      let u, me;
      if (!open) {
        try {
          u = jwt.verify(
            (req.headers.authorization || "").slice(7),
            secret,
          ).sub;
        } catch {
          check(false, "Sign in again", 401);
        }
      }
      const context = { u, me, b: req.body || {}, p: req.params, q: req.query };
      if (u && req.body?.image) context.image = await photo(req.body.image);
      const result = await tx(async () => {
        if (u) {
          context.me = await one(
            "SELECT * FROM user_profile WHERE user_id=?",
            u,
          );
          check(context.me, "Sign in again", 401);
        }
        await reset();
        return work(context);
      });
      // External requests and model inference must not hold a database transaction.
      res.json(
        (typeof result === "function" ? await result() : result) ?? {
          ok: true,
        },
      );
    } catch (e) {
      next(e);
    }
  });
const get = (...args) => route("get", ...args),
  post = (...args) => route("post", ...args),
  put = (...args) => route("put", ...args),
  del = (...args) => route("delete", ...args);
const token = (u) => ({
  token: jwt.sign({ sub: u }, secret, { expiresIn: "12h" }),
});
get("/health", () => ({ demo, database: pg ? "PostgreSQL" : "SQLite" }), true);
app.get("/api/cron/weekly", async (req, res, next) => {
  if (
    !process.env.CRON_SECRET ||
    req.headers.authorization !== "Bearer " + process.env.CRON_SECRET
  )
    return res.sendStatus(401);
  try {
    await tx(reset);
    res.set("Cache-Control", "no-store").json({ ok: true });
  } catch (e) {
    next(e);
  }
});
post(
  "/profiles/auth/register",
  async ({ b }) => {
    check(
      (await one("SELECT signup FROM settings")).signup,
      "Registration paused",
    );
    const username = field(b.username, 30).toLowerCase(),
      email = field(b.email, 150).toLowerCase();
    check(
      /^[a-z0-9_]{3,30}$/.test(username) && /^\S+@\S+\.\S+$/.test(email),
      "Check email and username (3+ letters, digits or underscores)",
      400,
    );
    check(
      typeof b.password === "string" &&
        b.password.length >= 8 &&
        Buffer.byteLength(b.password) <= 72,
      "Use 8 to 72 bytes for your password",
      400,
    );
    const user_id = id();
    await insert("user_profile", {
      user_id,
      username,
      email,
      full_name: field(b.full_name),
      city: field(b.city),
      interests: field(b.interests || "", 200, true),
      password_hash: await bcrypt.hash(b.password, 10),
      role: "MEMBER",
    });
    return token(user_id);
  },
  true,
);
post(
  "/profiles/auth/login",
  async ({ b }) => {
    const key = field(b.login, 150).toLowerCase();
    const a = await one(
      "SELECT * FROM user_profile WHERE username=? OR email=?",
      key,
      key,
    );
    check(
      a &&
        (hosted && /^u[0-5]$/.test(a.user_id)
          ? !!process.env.DEMO_ACCESS_KEY &&
            b.password === process.env.DEMO_ACCESS_KEY
          : await bcrypt.compare(String(b.password), a.password_hash)),
      "Incorrect username or password",
      401,
    );
    return token(a.user_id);
  },
  true,
);
get("/home", async ({ u, me }) => {
  delete me.password_hash;
  const leagues = await all(
    "SELECT l.*,m.role,m.status invitation FROM league l JOIN membership m ON l.league_id=m.league_id WHERE m.user_id=? AND m.status IN ('ACTIVE','INVITED') ORDER BY l.status,l.created_at DESC",
    u,
  );
  const friends = await all(
    "SELECT * FROM friend_connection WHERE (requester_id=? OR addressee_id=?) AND status!='REMOVED'",
    u,
    u,
  );
  const users = await all(
    "SELECT " + person + " FROM user_profile WHERE user_id<>?",
    u,
  );
  const tags = (s) =>
    s
      .toLowerCase()
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);
  for (const a of users) {
    const f = friends.find((x) =>
      [x.requester_id, x.addressee_id].includes(a.user_id),
    );
    a.link = f;
    a.shared = tags(a.interests).filter((x) => tags(me.interests).includes(x));
    if (
      a.privacy_level === "PRIVATE" ||
      (a.privacy_level === "FRIENDS_ONLY" && f?.status !== "ACCEPTED")
    ) {
      delete a.bio;
      delete a.interests;
    }
  }
  return {
    me,
    users: users.sort((a, b) => b.shared.length - a.shared.length),
    leagues,
    settings: await one("SELECT * FROM settings"),
  };
});
put("/profiles/me", async ({ b, u }) => {
  await all(
    "UPDATE user_profile SET full_name=?,bio=?,city=?,preferences=?,interests=?,privacy_level=?,photo_scope=? WHERE user_id=?",
    field(b.full_name),
    field(b.bio, 350, true),
    field(b.city),
    field(b.preferences, 200, true),
    field(b.interests, 200, true),
    choice(b.privacy_level, ["PRIVATE", "FRIENDS_ONLY", "PUBLIC"]),
    choice(b.photo_scope, ["League", "Friends", "Only me"]),
    u,
  );
});
del("/profiles/me", async ({ u, me, b }) => {
  check(
    await bcrypt.compare(String(b.password), me.password_hash),
    "Password required",
  );
  check(
    !(await one("SELECT league_id FROM league WHERE organizer_id=?", u)),
    "Delete leagues you own first.",
  );
  await all(
    "UPDATE weekly_standing_archive SET display_name='Former member' WHERE user_id=?",
    u,
  );
  await all("DELETE FROM user_profile WHERE user_id=?", u);
});
post("/friends/invite", async ({ u, b }) => {
  const v = field(b.user_id);
  check(
    v !== u &&
      (await one("SELECT user_id FROM user_profile WHERE user_id=?", v)),
  );
  const f = await friend(u, v);
  check(!f || f.status === "REMOVED", "Already connected");
  if (f)
    await all(
      "DELETE FROM friend_connection WHERE friendship_id=?",
      f.friendship_id,
    );
  await insert("friend_connection", {
    friendship_id: id(),
    requester_id: u,
    addressee_id: v,
  });
});
put("/friends/:id/accept", async ({ u, p }) => {
  check(
    await one(
      "UPDATE friend_connection SET status='ACCEPTED' WHERE friendship_id=? AND addressee_id=? AND status='PENDING' RETURNING friendship_id",
      p.id,
      u,
    ),
  );
});
del("/friends/:id", async ({ u, p }) => {
  check(
    await one(
      "UPDATE friend_connection SET status='REMOVED' WHERE friendship_id=? AND (requester_id=? OR addressee_id=?) RETURNING friendship_id",
      p.id,
      u,
      u,
    ),
  );
});
post("/leagues", async ({ u, b }) => {
  const league_id = id();
  await insert("league", {
    league_id,
    name: field(b.name),
    description: field(b.description || "", 300, true),
    organizer_id: u,
    deadline: deadline(),
  });
  await insert("membership", {
    membership_id: id(),
    league_id,
    user_id: u,
    status: "ACTIVE",
    role: "ORGANIZER",
  });
  if (Array.isArray(b.invites))
    for (const user_id of new Set(b.invites)) {
      check(
        (await friend(u, user_id))?.status === "ACCEPTED",
        "Invite an accepted friend",
      );
      await insert("membership", { membership_id: id(), league_id, user_id });
    }
  return { league_id };
});
put("/leagues/:id", async ({ u, b, p }) => {
  const l = await league(u, p.id);
  role(l);
  active(l);
  if (b.close) return archive(l, true);
  await all(
    "UPDATE league SET name=?,description=? WHERE league_id=?",
    field(b.name),
    field(b.description, 300, true),
    p.id,
  );
});
del("/leagues/:id", async ({ u, p }) => {
  check((await league(u, p.id)).organizer_id === u);
  await all("DELETE FROM league WHERE league_id=?", p.id);
});
post("/leagues/:id/members/invite", async ({ u, b, p }) => {
  active(await league(u, p.id));
  check(
    (await friend(u, b.user_id))?.status === "ACCEPTED",
    "Invite an accepted friend",
  );
  const member = await one(
    "SELECT * FROM membership WHERE league_id=? AND user_id=?",
    p.id,
    b.user_id,
  );
  check(member?.status !== "ACTIVE");
  if (member)
    await all(
      "UPDATE membership SET status='INVITED',role='MEMBER' WHERE membership_id=?",
      member.membership_id,
    );
  else
    await insert("membership", {
      membership_id: id(),
      league_id: p.id,
      user_id: b.user_id,
    });
});
put("/leagues/:id/members/join", async ({ u, p, b }) => {
  check(
    await one(
      "SELECT league_id FROM league WHERE league_id=? AND status='ACTIVE'",
      p.id,
    ),
  );
  check(
    await one(
      "UPDATE membership SET status=? WHERE user_id=? AND league_id=? AND status='INVITED' RETURNING user_id",
      b.decline ? "DECLINED" : "ACTIVE",
      u,
      p.id,
    ),
  );
});
put("/leagues/:id/members/:uid", async ({ u, b, p }) => {
  const l = await league(u, p.id);
  check(l.organizer_id !== p.uid, "Owner must close the league");
  if (b.remove) {
    if (u !== p.uid) role(l);
    await all(
      "UPDATE membership SET status='LEFT',role='MEMBER' WHERE league_id=? AND user_id=?",
      p.id,
      p.uid,
    );
  } else {
    check(l.organizer_id === u);
    active(l);
    await all(
      "UPDATE membership SET role=? WHERE league_id=? AND user_id=? AND status='ACTIVE'",
      choice(b.role, ["MEMBER", "ORGANIZER"]),
      p.id,
      p.uid,
    );
  }
});
get("/leagues/:id", async ({ u, p }) => {
  const l = await league(u, p.id);
  const members = await all(
    "SELECT u.full_name,u.avatar,m.* FROM membership m JOIN user_profile u ON m.user_id=u.user_id WHERE league_id=? AND status IN ('ACTIVE','INVITED')",
    p.id,
  );
  const challenges = await all(
    `SELECT c.*,(SELECT count(*) FROM challenge_entry e WHERE e.challenge_id=c.challenge_id) attempts,(SELECT status FROM challenge_entry e WHERE e.challenge_id=c.challenge_id AND e.user_id=?) mine FROM challenge c WHERE league_id=? AND week_no=? ORDER BY created_at DESC,cover`,
    u,
    p.id,
    l.current_week_no,
  );
  const history = await all(
    "SELECT * FROM weekly_standing_archive WHERE league_id=? ORDER BY week_no DESC,final_rank,completed_cnt DESC",
    p.id,
  );
  const feed = await all(
    `SELECT u.full_name,u.avatar,e.entry_id,e.user_id,e.status,e.caption,e.updated_at,c.title,c.challenge_id,c.cover,
 CASE WHEN e.status='ACCEPTED' AND e.proof_url<>'' AND
 (u.photo_scope='League' OR e.user_id=? OR ?='ORGANIZER' OR
 (u.photo_scope='Friends' AND EXISTS (
 SELECT 1 FROM friend_connection f WHERE f.status='ACCEPTED' AND
 ((f.requester_id=? AND f.addressee_id=e.user_id) OR (f.addressee_id=? AND f.requester_id=e.user_id)))))
 THEN CASE WHEN e.proof_url LIKE '/post%.webp' THEN e.proof_url ELSE NULL END
 ELSE '' END AS preview
 FROM challenge_entry e JOIN challenge c ON e.challenge_id=c.challenge_id JOIN user_profile u ON u.user_id=e.user_id
 WHERE c.league_id=? AND c.week_no=? ORDER BY e.updated_at DESC,e.entry_id LIMIT 30`,
    u,
    l.role,
    u,
    u,
    p.id,
    l.current_week_no,
  );
  return { l, members, challenges, board: await board(l), history, feed };
});
get("/media/item/:id", async ({ u, p }) => {
  const item = await one(
    "SELECT user_id,image_url FROM clothing_item WHERE item_id=?",
    p.id,
  );
  own(item, u);
  return { image: item.image_url };
});
get("/media/entry/:id", async ({ u, p, me }) => {
  const e = await one(
    "SELECT e.*,u.photo_scope FROM challenge_entry e JOIN user_profile u ON e.user_id=u.user_id WHERE entry_id=?",
    p.id,
  );
  check(e);
  if (!(me.role === "ADMIN" && e.is_reported)) {
    const { l } = await challenge(u, e.challenge_id);
    check(
      e.user_id === u ||
        l.role === "ORGANIZER" ||
        e.photo_scope === "League" ||
        (e.photo_scope === "Friends" &&
          (await friend(u, e.user_id))?.status === "ACCEPTED"),
    );
  }
  return { image: e.proof_url };
});
get("/closet", async ({ u }) => {
  const items = await all(
    "SELECT * FROM clothing_item WHERE user_id=? ORDER BY created_at DESC",
    u,
  );
  const outfits = await all(
    "SELECT * FROM outfit WHERE user_id=? ORDER BY created_at DESC",
    u,
  );
  const links = await all(
    "SELECT i.* FROM outfit_item i JOIN outfit o ON o.outfit_id=i.outfit_id WHERE o.user_id=?",
    u,
  );
  for (const o of outfits)
    o.ids = links
      .filter((x) => x.outfit_id === o.outfit_id)
      .map((x) => x.item_id);
  splitMedia(items, "image_url", "item_id", "item");
  return { items, outfits };
});
get(
  "/closet/weather",
  ({ me }) =>
    () =>
      weather(me.city),
);
for (const kind of ["items", "outfits"]) {
  const item = kind === "items",
    table = item ? "clothing_item" : "outfit",
    key = item ? "item_id" : "outfit_id";
  const lookup = async (u, k) => {
    const row = await one("SELECT * FROM " + table + " WHERE " + key + "=?", k);
    own(row, u);
    return row;
  };
  del("/closet/" + kind + "/:id", async ({ u, p }) => {
    await lookup(u, p.id);
    if (item)
      check(
        !(await one("SELECT item_id FROM outfit_item WHERE item_id=?", p.id)),
        "Remove this piece from saved outfits first",
      );
    await all("DELETE FROM " + table + " WHERE " + key + "=?", p.id);
  });
  for (const edit of [false, true])
    (edit ? put : post)(
      "/closet/" + kind + (edit ? "/:id" : ""),
      async ({ u, b, p, image }) => {
        const k = p.id || id(),
          old = edit ? await lookup(u, k) : null;
        if (item) {
          const data = {
            name: field(b.name),
            category: choice(b.category, [
              "TOP",
              "BOTTOM",
              "SHOES",
              "OUTERWEAR",
              "ACCESSORY",
            ]),
            color: field(b.color),
            weather_tag: choice(b.weather_tag, [
              "WARM",
              "COOL",
              "COLD",
              "RAINY",
              "ALL_WEATHER",
            ]),
            image_url: image || old?.image_url || "",
          };
          if (edit)
            await all(
              "UPDATE clothing_item SET name=?,category=?,color=?,weather_tag=?,image_url=? WHERE item_id=?",
              ...Object.values(data),
              k,
            );
          else await insert(table, { item_id: k, user_id: u, ...data });
        } else {
          check(
            Array.isArray(b.ids) &&
              new Set(b.ids).size >= 2 &&
              b.ids.length <= 20,
            "Choose 2 to 20 different pieces",
            400,
          );
          const title = field(b.title),
            caption = field(b.caption || "", 300, true);
          if (edit) {
            await all(
              "UPDATE outfit SET title=?,caption=? WHERE outfit_id=?",
              title,
              caption,
              k,
            );
            await all("DELETE FROM outfit_item WHERE outfit_id=?", k);
          } else
            await insert(table, { outfit_id: k, user_id: u, title, caption });
          for (const item_id of b.ids) {
            own(
              await one(
                "SELECT user_id FROM clothing_item WHERE item_id=?",
                item_id,
              ),
              u,
            );
            await insert("outfit_item", { outfit_id: k, item_id });
          }
        }
        return { id: k };
      },
    );
}
post("/closet/outfits/:id/ai-tips", async ({ u, p }) => {
  const items = await all(
    "SELECT name,category,color,weather_tag FROM clothing_item c JOIN outfit_item i ON c.item_id=i.item_id WHERE c.user_id=? AND i.outfit_id=?",
    u,
    p.id,
  );
  check(items.length);
  return () => assist(null, items);
});
post("/leagues/:id/draft", async ({ u, p, b }) => {
  role(await league(u, p.id));
  return () =>
    assist(
      choice(b.type, ["FITNESS", "OUTFIT"]),
      null,
      field(b.topic || "", 120, true),
    );
});
for (const edit of [false, true])
  (edit ? put : post)(
    "/leagues/:id/challenges" + (edit ? "/:cid" : ""),
    async ({ u, p, b }) => {
      const l = await league(u, p.id);
      active(l);
      role(l);
      const title = field(b.title),
        type = choice(b.type, ["FITNESS", "OUTFIT"]),
        completion_rules = field(b.completion_rules, 600);
      check(
        !b.starts || Number.isFinite(Date.parse(b.starts)),
        "Invalid start date",
        400,
      );
      const starts = b.starts ? new Date(b.starts).toISOString() : now();
      check(starts < l.deadline, "Start before Sunday 23:59 PKT", 400);
      const cover = type === "OUTFIT" ? (b.alt ? 3 : 1) : b.alt ? 2 : 0;
      if (edit) {
        check(
          await one(
            "UPDATE challenge SET title=?,type=?,completion_rules=?,starts=?,cover=? WHERE challenge_id=? AND league_id=? AND starts>? AND status='ACTIVE' RETURNING challenge_id",
            title,
            type,
            completion_rules,
            starts,
            cover,
            p.cid,
            p.id,
            now(),
          ),
          "Rules are locked",
        );
      } else
        return insert("challenge", {
          challenge_id: id(),
          league_id: p.id,
          title,
          type,
          completion_rules,
          cover,
          starts,
          status: "ACTIVE",
          week_no: l.current_week_no,
          deadline: l.deadline,
        });
    },
  );
del("/challenges/:id", async ({ u, p }) => {
  const { l, c } = await challenge(u, p.id);
  role(l);
  check(c.starts > now(), "Started challenges are archived automatically");
  await all("DELETE FROM challenge WHERE challenge_id=?", p.id);
});
get("/challenges/:id/entries", async ({ u, p }) => {
  const { l, c } = await challenge(u, p.id);
  const entries = await all(
    `SELECT e.*,u.full_name,u.avatar,u.photo_scope FROM challenge_entry e JOIN user_profile u ON e.user_id=u.user_id WHERE e.challenge_id=? ORDER BY e.updated_at DESC`,
    p.id,
  );
  const comments = await all(
    "SELECT t.*,u.full_name FROM comment t JOIN user_profile u ON t.author_id=u.user_id JOIN challenge_entry e ON e.entry_id=t.entry_id WHERE e.challenge_id=? ORDER BY t.created_at",
    p.id,
  );
  const votes = await all(
    "SELECT r.* FROM rating r JOIN challenge_entry e ON r.entry_id=e.entry_id WHERE e.challenge_id=?",
    p.id,
  );
  for (const e of entries) {
    const connected = (await friend(u, e.user_id))?.status === "ACCEPTED";
    if (
      e.user_id !== u &&
      l.role !== "ORGANIZER" &&
      (e.photo_scope === "Only me" ||
        (e.photo_scope === "Friends" && !connected))
    )
      e.proof_url = "";
    e.comments = comments.filter((x) => x.entry_id === e.entry_id);
    const v = votes.filter((x) => x.entry_id === e.entry_id);
    e.votes = v.reduce((s, x) => s + x.score_value, 0);
    e.vote = v.find((x) => x.voter_id === u)?.score_value;
    e.connected = connected;
  }
  splitMedia(entries, "proof_url", "entry_id", "entry");
  return { entries, c };
});
for (const edit of [false, true])
  (edit ? put : post)(
    "/challenges/:id/entries" + (edit ? "/:eid" : ""),
    async ({ u, p, b, image }) => {
      const { c } = await challenge(u, p.id);
      live(c);
      const old = edit
        ? await one(
            "SELECT * FROM challenge_entry WHERE entry_id=? AND challenge_id=?",
            p.eid,
            p.id,
          )
        : null;
      if (edit) own(old, u);
      const proof_url = image || old?.proof_url || "",
        caption = field(b.caption || "", 350, true);
      let outfit_id = null,
        look = "",
        activity_log = "";
      if (c.type === "OUTFIT") {
        check(proof_url, "Add an outfit photo", 400);
        outfit_id = field(b.outfit_id);
        const outfit = await one(
          "SELECT * FROM outfit WHERE outfit_id=?",
          outfit_id,
        );
        own(outfit, u);
        const items = await all(
          "SELECT name FROM clothing_item c JOIN outfit_item i ON i.item_id=c.item_id WHERE i.outfit_id=?",
          outfit_id,
        );
        look = outfit.title + " • " + items.map((i) => i.name).join(", ");
      } else activity_log = field(b.activity_log, 600);
      const entry_id = p.eid || id(),
        stamp = now(),
        model = image
          ? "Checking image"
          : old?.ai_model_used || "Workout log • manual review";
      const data = {
        proof_url,
        caption,
        activity_log,
        outfit_id,
        look,
        updated_at: stamp,
        ai_model_used: model,
        ai_authenticity_label: image
          ? "SUSPICIOUS"
          : old?.ai_authenticity_label || "SUSPICIOUS",
        ai_authenticity_score: image ? 0 : old?.ai_authenticity_score || 0,
      };
      if (edit) {
        await all(
          "UPDATE challenge_entry SET proof_url=?,caption=?,activity_log=?,outfit_id=?,look=?,updated_at=?,ai_model_used=?,ai_authenticity_label=?,ai_authenticity_score=?,status='SUBMITTED',pts=0 WHERE entry_id=?",
          ...Object.values(data),
          entry_id,
        );
        await all("DELETE FROM rating WHERE entry_id=?", entry_id);
      } else
        await insert("challenge_entry", {
          entry_id,
          user_id: u,
          challenge_id: p.id,
          ...data,
        });
      return async () => {
        if (image) {
          const inference = proof(Buffer.from(image.split(",")[1], "base64"))
            .then((r) =>
              tx(() =>
                all(
                  "UPDATE challenge_entry SET ai_model_used=?,ai_authenticity_label=?,ai_authenticity_score=? WHERE entry_id=? AND updated_at=?",
                  r?.ai_model_used || "Model unavailable • manual review",
                  r?.ai_authenticity_label || "SUSPICIOUS",
                  r?.ai_authenticity_score || 0,
                  entry_id,
                  stamp,
                ),
              ),
            )
            .catch(console.error);
          if (process.env.VERCEL) await inference;
        }
        return { entry_id };
      };
    },
  );
del("/entries/:id", async ({ u, p }) => {
  const { e } = await entry(u, p.id);
  own(e, u);
  await all("DELETE FROM challenge_entry WHERE entry_id=?", p.id);
});
put("/entries/:id/review", async ({ u, p, b }) => {
  const { l, e } = await entry(u, p.id);
  role(l);
  check(!e.is_reported, "Awaiting moderation");
  check(
    e.user_id !== u ||
      (l.organizer_id === u &&
        !(await one(
          "SELECT user_id FROM membership WHERE league_id=? AND role='ORGANIZER' AND status='ACTIVE' AND user_id<>?",
          l.league_id,
          u,
        ))),
    "Another organizer must review your entry",
  );
  await all(
    "UPDATE challenge_entry SET status=?,pts=? WHERE entry_id=?",
    b.accept ? "ACCEPTED" : "FLAGGED",
    b.accept ? 10 : 0,
    p.id,
  );
});
for (const method of [post, put, del])
  method("/entries/:id/ratings", async ({ u, p, b }) => {
    const { e, c } = await entry(u, p.id);
    check(
      e.user_id !== u && c.type === "OUTFIT",
      "Only peer outfits can be rated",
    );
    if (method === del) {
      await all("DELETE FROM rating WHERE entry_id=? AND voter_id=?", p.id, u);
      return;
    }
    check(
      e.status === "ACCEPTED" &&
        (await friend(u, e.user_id))?.status === "ACCEPTED",
      "Accepted friends only",
    );
    const score_value = choice(Number(b.score), [1, 2, 3, 4, 5]);
    if (method === post)
      await insert("rating", {
        rating_id: id(),
        entry_id: p.id,
        voter_id: u,
        score_value,
      });
    else
      check(
        await one(
          "UPDATE rating SET score_value=? WHERE entry_id=? AND voter_id=? RETURNING rating_id",
          score_value,
          p.id,
          u,
        ),
      );
  });
post("/entries/:id/comments", async ({ u, b, p }) => {
  await entry(u, p.id);
  return insert("comment", {
    comment_id: id(),
    entry_id: p.id,
    author_id: u,
    content: field(b.content, 400),
  });
});
for (const method of [put, del])
  method("/comments/:id", async ({ u, p, b }) => {
    const t = await one("SELECT * FROM comment WHERE comment_id=?", p.id);
    check(t?.author_id === u);
    await entry(u, t.entry_id);
    if (method === put)
      await all(
        "UPDATE comment SET content=? WHERE comment_id=?",
        field(b.content, 400),
        p.id,
      );
    else await all("DELETE FROM comment WHERE comment_id=?", p.id);
  });
for (const [kind, table, key] of [
  ["entries", "challenge_entry", "entry_id"],
  ["comments", "comment", "comment_id"],
]) {
  post("/" + kind + "/:id/report", async ({ u, p }) => {
    const row = await one(
      "SELECT * FROM " + table + " WHERE " + key + "=?",
      p.id,
    );
    check(row);
    await entry(u, row.entry_id);
    await all(
      "UPDATE " + table + " SET is_reported=1 WHERE " + key + "=?",
      p.id,
    );
  });
  put("/moderation/" + kind + "/:id", async ({ me, p, b }) => {
    admin(me);
    await all(
      (b.remove ? "DELETE FROM " : "UPDATE ") +
        table +
        (b.remove ? "" : " SET is_reported=0") +
        " WHERE " +
        key +
        "=? AND is_reported=1",
      p.id,
    );
  });
}
post("/moderation/model-check", ({ me }) => {
  admin(me);
  return async () => {
    const sample =
      await require("node:fs/promises").readFile("public/post24.webp");
    const result = await proof(sample);
    check(result, "Image model unavailable", 503);
    return result;
  };
});
get("/moderation", async ({ me }) => {
  admin(me);
  const entries = await all(
    "SELECT * FROM challenge_entry WHERE is_reported=1",
  );
  splitMedia(entries, "proof_url", "entry_id", "entry");
  return {
    entries,
    comments: await all("SELECT * FROM comment WHERE is_reported=1"),
  };
});
put("/settings", async ({ me, b }) => {
  admin(me);
  await all(
    "UPDATE settings SET signup=?,notice=?",
    b.signup ? 1 : 0,
    field(b.notice, 240, true),
  );
});
app.use((err, req, res, next) => {
  const duplicate = /unique constraint|duplicate key/i.test(err.message);
  if (!duplicate && !err.status) console.error(err);
  res.status(duplicate ? 409 : err.status || 500).json({
    error: duplicate
      ? "This record already exists."
      : err.status
        ? err.message
        : "Could not save this request.",
  });
});
async function initialize() {
  if (
    hosted &&
    (!pg || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
  )
    throw Error(
      "Configure DATABASE_URL and a JWT_SECRET of at least 32 characters",
    );
  await init();
  if (demo) await tx(require("./seed"));
  if (process.env.ADMIN_USER_ID)
    await tx(() =>
      all(
        "UPDATE user_profile SET role='ADMIN' WHERE user_id=?",
        process.env.ADMIN_USER_ID,
      ),
    );
  await tx(reset);
}
let ready;
module.exports = async function handler(req, res) {
  try {
    ready ??= initialize();
    await ready;
  } catch (e) {
    ready = null;
    console.error("Initialization failed", e.code || e.name);
    return res
      .status(503)
      .json({ error: "Database unavailable. Check server configuration." });
  }
  return app(req, res);
};
async function start() {
  const { TLS_CERT_FILE, TLS_KEY_FILE } = process.env;
  if (!!TLS_CERT_FILE !== !!TLS_KEY_FILE)
    throw Error("Set both TLS_CERT_FILE and TLS_KEY_FILE for HTTPS");
  const server = TLS_CERT_FILE
    ? require("node:https").createServer(
        {
          cert: require("node:fs").readFileSync(TLS_CERT_FILE),
          key: require("node:fs").readFileSync(TLS_KEY_FILE),
        },
        app,
      )
    : require("node:http").createServer(app);
  await initialize();
  // Railway can sleep between requests. Startup and API requests also run reset.
  if (!railway)
    setInterval(() => tx(reset).catch(console.error), 10000).unref();
  const port = process.env.PORT || 5000;
  server.listen(port, process.env.APP_HOST || "127.0.0.1", () =>
    console.log(
      "VibeLeague " +
        (TLS_CERT_FILE ? "https" : "http") +
        "://localhost:" +
        port,
    ),
  );
}
if (require.main === module)
  start().catch((e) => {
    console.error(e);
    process.exit(1);
  });
