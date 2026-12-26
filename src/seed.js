const { insert, one, id } = require("./db");
const { deadline } = require("./score");
module.exports = async () => {
  if (await one("SELECT user_id FROM user_profile LIMIT 1")) return;
  const password_hash = require("bcryptjs").hashSync("VibeLeague@2026", 10);
  const names = [
    "Asad Hayat",
    "Sara Malik",
    "Affan Tarar",
    "Zain Ali",
    "Ayesha Noor",
    "Haris Khan",
  ];
  for (const [i, full_name] of names.entries()) {
    const user_id = "u" + i;
    await insert("user_profile", {
      user_id,
      full_name,
      username: [
        "asadhayat",
        "saramalik",
        "affantarar",
        "zainali",
        "ayeshanoor",
        "hariskhan",
      ][i],
      email:
        [
          "asad.241792",
          "sara.demo",
          "affan.241894",
          "zain.demo",
          "ayesha.demo",
          "haris.peer",
        ][i] + "@students.au.edu.pk",
      role: i ? "MEMBER" : "ADMIN",
      password_hash,
      avatar: "/face" + i + ".webp",
      interests:
        i % 2 ? "running, streetwear, travel" : "fitness, running, streetwear",
      privacy_level: "FRIENDS_ONLY",
      bio: "Weekend runs and everyday style.",
    });
    if (i === 0)
      await insert("league", {
        league_id: "capital",
        name: "Capital Crew",
        organizer_id: user_id,
        current_week_no: 8,
        description: "Our Islamabad running and streetwear club.",
        deadline: deadline(),
      });
    if (i === 5) continue;
    await insert("membership", {
      membership_id: id(),
      league_id: "capital",
      user_id,
      role: i ? "MEMBER" : "ORGANIZER",
      status: "ACTIVE",
    });
    for (let j = 0; j < i; j++)
      await insert("friend_connection", {
        friendship_id: id(),
        requester_id: "u" + j,
        addressee_id: user_id,
        status: "ACCEPTED",
      });
    await insert("outfit", {
      outfit_id: "o" + i,
      user_id,
      title: "Off duty",
      caption: "A relaxed neutral palette.",
    });
    for (let j = 0; j < 3; j++) {
      const item_id = id();
      await insert("clothing_item", {
        user_id,
        item_id,
        name: ["Cotton tee", "Track pants", "Court sneakers"][j],
        category: ["TOP", "BOTTOM", "SHOES"][j],
        color: ["Cream", "Black", "White"][j],
        weather_tag: ["WARM", "COOL", "ALL_WEATHER"][j],
        image_url: "/face" + (6 + j) + ".webp",
      });
      await insert("outfit_item", { item_id, outfit_id: "o" + i });
    }
    await insert("weekly_standing_archive", {
      standing_id: id(),
      league_id: "capital",
      week_no: 7,
      user_id,
      display_name: full_name,
      completed_cnt: 5 - i,
      base_points: 50 - i * 10,
      total_points: 50 - i * 10,
      final_rank: i + 1,
      archived_at: new Date(Date.parse(deadline()) - 604800000).toISOString(),
    });
  }
  for (const [cover, title] of [
    "5K Run Club",
    "Neutral Layers",
    "Push-up Power",
    "Street Style",
  ].entries()) {
    const challenge_id = "c" + cover;
    await insert("challenge", {
      challenge_id,
      league_id: "capital",
      title,
      cover,
      type: cover % 2 ? "OUTFIT" : "FITNESS",
      completion_rules: [
        "Run or walk 5 km this week. Log your route, distance and time.",
        "Pair two or more neutral pieces from your closet and share a flat lay.",
        "Complete 50 push-ups at your own pace. Log your sets and reps.",
        "Build a streetwear look around one bold layer. Share your outfit photo.",
      ][cover],
      starts: new Date(Date.parse(deadline()) - 604800000).toISOString(),
      deadline: deadline(),
      week_no: 8,
      status: "ACTIVE",
    });
    for (const i of [
      [0, 1, 2, 3],
      [1, 2, 4],
      [0, 1, 4],
      [2, 3],
    ][cover]) {
      const entry_id = "e" + cover + i;
      await insert("challenge_entry", {
        entry_id,
        challenge_id,
        user_id: "u" + i,
        outfit_id: cover % 2 ? "o" + i : null,
        proof_url: "/sport" + cover + ".webp",
        activity_log:
          cover % 2
            ? ""
            : cover
              ? "5 sets of 10 reps"
              : "5 km • " + (28 + i) + " min • F-9 Park",
        caption: [
          "Early miles in the park",
          "Keeping it simple",
          "Done before breakfast",
          "Weekend in the city",
        ][cover],
        look:
          cover % 2 ? "Off duty • Cotton tee, Track pants, Court sneakers" : "",
        status: "ACCEPTED",
        pts: 10,
        ai_model_used: "Demo sample",
      });
      if (cover % 2)
        for (let j = 1; j <= i && j < 4; j++)
          if (j !== i)
            await insert("rating", {
              rating_id: id(),
              entry_id,
              voter_id: "u" + j,
              score_value: 5 - j,
            });
    }
  }
  await insert("comment", {
    comment_id: id(),
    entry_id: "e01",
    author_id: "u2",
    content: "Great pace! Same route next week?",
  });
  await require("./demo-content")();
};
