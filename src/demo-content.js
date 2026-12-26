const { one, insert, id } = require("./db");

const pieces = [
  ["Bomber jacket", "OUTERWEAR", "Cobalt", "COOL"],
  ["Overshirt", "OUTERWEAR", "Rust", "COOL"],
  ["Cable knit", "TOP", "Cream", "COLD"],
  ["Chinos", "BOTTOM", "Sand", "ALL_WEATHER"],
  ["Baseball cap", "ACCESSORY", "Navy", "WARM"],
  ["Trench coat", "OUTERWEAR", "Tan", "RAINY"],
];
const looks = {
  11: ["Sunday knit", [2, 3]],
  12: ["Campus classics", [3, 4]],
  14: ["Cloud cover", [5, 2]],
  32: ["Electric blue", [0, 4]],
  33: ["Golden hour", [1, 3]],
};

// Entry suffix, caption, activity, commenter and comment. Order mixes fitness and outfit entries.
const posts = [
  [
    "32",
    "Found this bomber in my brother’s closet. He wants it back.",
    "",
    3,
    "Tell him it’s staying until voting closes.",
  ],
  [
    "01",
    "First time under 30 minutes! The shady loop helped.",
    "5 km · 29:42 · F-9 Park",
    1,
    "Yes! Meet by the west gate at seven?",
  ],
  [
    "14",
    "Keeping the trench by the door until this drizzle clears.",
    "",
    0,
    "I’d try this with the navy cap too.",
  ],
  [
    "20",
    "Finished the last ten just as the court filled up.",
    "5 sets of 10 · outdoor court",
    2,
    "Save me a spot tomorrow!",
  ],
  [
    "11",
    "Pulled out the thick knit for an early coffee run.",
    "",
    4,
    "The white sneakers pick up the cream so well.",
  ],
  [
    "02",
    "Took the longer way home for this view of the hills.",
    "5.3 km · 32:10 · Margalla Road",
    0,
    "Worth the extra stretch. Send the route?",
  ],
  [
    "33",
    "Finally wearing the rust overshirt I thrifted in F-7.",
    "",
    1,
    "What a find. I’m coming along next time.",
  ],
  [
    "24",
    "Park benches make a surprisingly good outdoor gym.",
    "10 sets of 5 incline push-ups",
    3,
    "That’s my usual cooldown spot!",
  ],
  [
    "00",
    "Broke in the new pair with twelve laps and a bit.",
    "5 km · 28:14 · sports complex track",
    4,
    "How did the shoes feel by the last lap?",
  ],
  [
    "12",
    "A white tee, sand chinos and one very well-travelled cap.",
    "",
    1,
    "That cap has been on every trip since May.",
  ],
  [
    "21",
    "A few sets on the balcony between lectures.",
    "2 rounds of 15, 2 rounds of 10",
    4,
    "I’m borrowing this split for tomorrow.",
  ],
  [
    "03",
    "Impossible to lose these shoes in the morning crowd.",
    "5 km · 31:06 · Lake View Park",
    2,
    "Spotted you from the other side of the lake.",
  ],
];

module.exports = async function addDemoContent() {
  for (let i = 0; i < 5; i++) {
    const user_id = "u" + i;
    for (const [
      index,
      [name, category, color, weather_tag],
    ] of pieces.entries()) {
      await insert("clothing_item", {
        item_id: user_id + "-piece-" + index,
        user_id,
        name,
        category,
        color,
        weather_tag,
        image_url: "/piece" + index + ".webp",
      });
    }
    for (const [key, [title, indices]] of Object.entries(looks)) {
      const outfit_id = user_id + "-look-" + key;
      await insert("outfit", {
        outfit_id,
        user_id,
        title,
        caption: indices.map((j) => pieces[j][2]).join(" + "),
      });
      for (const j of indices)
        await insert("outfit_item", {
          outfit_id,
          item_id: user_id + "-piece-" + j,
        });
    }
  }
  const { starts } = await one(
    "SELECT starts FROM challenge WHERE challenge_id='c0'",
  );
  const now = Date.now();
  const spacing = Math.min(
    3600000,
    Math.max(1, (now - Date.parse(starts)) / (posts.length + 1)),
  );
  for (const [
    index,
    [key, caption, activity, author, content],
  ] of posts.entries()) {
    const entry_id = "e" + key;
    const user = "u" + key[1];
    const time = new Date(now - (index + 1) * spacing).toISOString();
    const outfit = looks[key];
    const look = outfit
      ? outfit[0] + " · " + outfit[1].map((j) => pieces[j][0]).join(", ")
      : "";
    const updated = await one(
      `UPDATE challenge_entry SET proof_url=?, caption=?, activity_log=?, outfit_id=?, look=?, submitted_at=?, updated_at=?
       WHERE entry_id=? AND user_id=? AND ai_model_used='Demo sample' AND proof_url=? RETURNING entry_id`,
      "/post" + key + ".webp",
      caption,
      activity,
      outfit ? user + "-look-" + key : null,
      look,
      time,
      time,
      entry_id,
      user,
      "/sport" + key[0] + ".webp",
    );
    if (updated)
      await insert("comment", {
        comment_id: id(),
        entry_id,
        author_id: "u" + author,
        content,
      });
  }
};
