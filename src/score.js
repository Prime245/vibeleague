const { all, one, insert, id } = require("./db");
const week = 604800000;
function deadline(now = Date.now()) {
  // Pakistan is UTC+5. Sunday 23:59 PKT is 18:59 UTC.
  const d = new Date(now + 18000000);
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
  d.setUTCHours(18, 59, 0, 0);
  return new Date(+d + (+d <= now ? week : 0)).toISOString();
}
function rank(rows, key) {
  rows.sort((a, b) => b[key] - a[key] || b.completed_cnt - a.completed_cnt);
  let n = 0;
  rows.forEach((r, i) => {
    if (!i || rows[i - 1][key] !== r[key]) n = i + 1;
    r.final_rank = n;
  });
  return rows;
}
async function board(l) {
  const users = await all(
    "SELECT u.user_id,full_name display_name,avatar FROM membership m JOIN user_profile u ON m.user_id=u.user_id WHERE league_id=? AND m.status='ACTIVE'",
    l.league_id,
  );
  const rows = users.map((u) => ({
    ...u,
    completed_cnt: 0,
    base_points: 0,
    bonus_points: 0,
    total_points: 0,
  }));
  const entries = await all(
    `SELECT e.user_id,e.entry_id,c.challenge_id,c.type,coalesce(sum(r.score_value),0) votes FROM challenge_entry e JOIN challenge c ON c.challenge_id=e.challenge_id LEFT JOIN rating r ON e.entry_id=r.entry_id WHERE c.league_id=? AND c.week_no=? AND e.status='ACCEPTED' GROUP BY e.user_id,e.entry_id,c.challenge_id,c.type`,
    l.league_id,
    l.current_week_no,
  );
  for (const entry of entries) {
    const user = rows.find((u) => u.user_id === entry.user_id);
    if (!user) continue;
    user.completed_cnt++;
    user.base_points += 10;
    if (entry.type === "OUTFIT" && Number(entry.votes)) {
      const place = entries.filter(
        (x) =>
          x.challenge_id === entry.challenge_id &&
          Number(x.votes) > Number(entry.votes) &&
          rows.some((u) => u.user_id === x.user_id),
      ).length;
      user.bonus_points += [5, 3, 1][place] || 0;
    }
    user.total_points = user.base_points + user.bonus_points;
  }
  return rank(rows, "total_points");
}
async function archive(l, close = false) {
  for (const { avatar, ...r } of await board(l))
    await insert("weekly_standing_archive", {
      standing_id: id(),
      league_id: l.league_id,
      week_no: l.current_week_no,
      ...r,
    });
  await all(
    "UPDATE challenge SET status='ARCHIVED' WHERE league_id=? AND week_no=?",
    l.league_id,
    l.current_week_no,
  );
  if (close)
    await all(
      "UPDATE league SET status='CLOSED' WHERE league_id=?",
      l.league_id,
    );
  else
    await all(
      "UPDATE league SET current_week_no=current_week_no+1,deadline=? WHERE league_id=?",
      deadline(),
      l.league_id,
    );
}
async function reset() {
  for (const l of await all(
    "SELECT * FROM league WHERE status='ACTIVE' AND deadline<=?",
    new Date().toISOString(),
  ))
    await archive(l);
}
module.exports = { deadline, board, reset, archive };
