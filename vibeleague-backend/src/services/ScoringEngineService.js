const { query, queryOne, execute } = require('../config/database');
const { generateId } = require('../utils/security');

/**
 * ScoringEngineService (FR-12, UC-06, Figure 4, Figure 9, Figure 13)
 *
 * Deterministic Weekly Scoring Rules:
 * - BASE_POINTS = 10 for every completed and accepted (non-FAKE/non-REMOVED) fitness or outfit challenge entry.
 * - OUTFIT PLACEMENT BONUSES = [5, 3, 1] for 1st, 2nd, and 3rd place within each OUTFIT challenge based on peer votes.
 * - Tied outfit votes within a challenge share the placement bonus (UC-06 Extension 3a).
 * - Overall League Leaderboard ties share a rank, and break by total completed challenges when a single winner is needed.
 * - Sunday 23:59 Archive & Reset: saves standings into WEEKLY_STANDING_ARCHIVE and advances league current_week_no.
 */

const BASE_POINTS = 10;
const BONUSES = [5, 3, 1];

/**
 * Computes live or end-of-week standings for a given league and week_no.
 */
async function computeWeeklyStandings(leagueId, weekNo = null) {
  const league = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
  if (!league) {
    throw new Error('League not found');
  }
  const targetWeek = weekNo !== null ? Number(weekNo) : Number(league.current_week_no || 1);

  // Get all ACTIVE members of the league
  const members = await query(
    `SELECT m.user_id, m.role, u.username, u.full_name, u.city
     FROM MEMBERSHIP m
     JOIN USER_PROFILE u ON u.user_id = m.user_id
     WHERE m.league_id = ? AND m.status = 'ACTIVE'`,
    [leagueId]
  );

  // Initialize scoreboard map per member
  const scoreMap = new Map();
  for (const m of members) {
    scoreMap.set(m.user_id, {
      user_id: m.user_id,
      username: m.username,
      full_name: m.full_name,
      role: m.role,
      week_no: targetWeek,
      completed_cnt: 0,
      base_points: 0,
      bonus_points: 0,
      total_points: 0,
      final_rank: 1,
      tie_breaker_winner_order: 1
    });
  }

  // Fetch challenges for this league & week
  const challenges = await query(
    'SELECT * FROM CHALLENGE WHERE league_id = ? AND week_no = ?',
    [leagueId, targetWeek]
  );

  for (const ch of challenges) {
    const basePts = Number(ch.base_points || BASE_POINTS);
    // Fetch eligible entries (SUBMITTED or ACCEPTED, and not classified FAKE)
    const entries = await query(
      `SELECT e.*,
              (SELECT COUNT(*) FROM RATING r WHERE r.entry_id = e.entry_id) AS vote_count
       FROM CHALLENGE_ENTRY e
       WHERE e.challenge_id = ?
         AND e.status IN ('SUBMITTED', 'ACCEPTED')
         AND e.ai_authenticity_label != 'FAKE'`,
      [ch.challenge_id]
    );

    // 1. Award Base Points (10 pts per completed & accepted challenge)
    for (const entry of entries) {
      if (!scoreMap.has(entry.user_id)) continue;
      const memberScore = scoreMap.get(entry.user_id);
      memberScore.completed_cnt += 1;
      memberScore.base_points += basePts;
    }

    // 2. For OUTFIT challenges, tally peer votes and award 5 / 3 / 1 placement bonuses
    if (ch.type === 'OUTFIT' && entries.length > 0) {
      const votedEntries = entries
        .map((e) => ({ ...e, vote_count: Number(e.vote_count || 0) }))
        .filter((e) => e.vote_count > 0)
        .sort((a, b) => b.vote_count - a.vote_count);

      // Distinct vote totals in descending order for dense placement bonus (UC-06 3a: tied outfit votes receive corresponding bonus)
      const distinctVoteCounts = [...new Set(votedEntries.map((e) => e.vote_count))];
      for (let tierIdx = 0; tierIdx < Math.min(3, distinctVoteCounts.length); tierIdx++) {
        const tierVoteCount = distinctVoteCounts[tierIdx];
        const bonus = BONUSES[tierIdx];
        const tiedEntries = votedEntries.filter((e) => e.vote_count === tierVoteCount);
        for (const winnerEntry of tiedEntries) {
          if (scoreMap.has(winnerEntry.user_id)) {
            scoreMap.get(winnerEntry.user_id).bonus_points += bonus;
          }
        }
      }
    }
  }

  // Compute totals
  const standings = Array.from(scoreMap.values()).map((s) => ({
    ...s,
    total_points: s.base_points + s.bonus_points
  }));

  // Sort by total_points DESC, then completed_cnt DESC (Tie-breaker rule from Section 1 & FR-12)
  standings.sort((a, b) => {
    if (b.total_points !== a.total_points) return b.total_points - a.total_points;
    if (b.completed_cnt !== a.completed_cnt) return b.completed_cnt - a.completed_cnt;
    return a.full_name.localeCompare(b.full_name);
  });

  // Assign shared rank for exact ties (total_points) and single-winner tie-resolved order
  let currentRank = 1;
  for (let i = 0; i < standings.length; i++) {
    if (i > 0 && standings[i].total_points < standings[i - 1].total_points) {
      currentRank = i + 1;
    }
    standings[i].final_rank = currentRank;
    standings[i].tie_breaker_winner_order = i + 1;
  }

  return {
    league_id: leagueId,
    league_name: league.name,
    week_no: targetWeek,
    scoring_rules: {
      base_points_per_challenge: BASE_POINTS,
      outfit_placement_bonuses: { first: 5, second: 3, third: 1 },
      tie_breaker: 'Ties share a rank and break by total completed challenges when a single winner is needed.'
    },
    standings
  };
}

/**
 * Sunday 23:59 Archive & Reset Workflow (UC-06, Figure 9, Figure 13)
 * - Locks active challenges for the ending week
 * - Computes final base + bonus points and resolves ties
 * - Persists records to WEEKLY_STANDING_ARCHIVE
 * - Advances league to next weekly round
 */
async function archiveAndResetWeek(leagueId) {
  const league = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
  if (!league) throw new Error('League not found');
  const endingWeek = Number(league.current_week_no || 1);

  const result = await computeWeeklyStandings(leagueId, endingWeek);

  // Remove any existing archive snapshot for the same (league_id, week_no) to keep idempotency
  await execute('DELETE FROM WEEKLY_STANDING_ARCHIVE WHERE league_id = ? AND week_no = ?', [
    leagueId,
    endingWeek
  ]);

  const archivedRecords = [];
  for (const row of result.standings) {
    const standingId = generateId();
    await execute(
      `INSERT INTO WEEKLY_STANDING_ARCHIVE
        (standing_id, league_id, user_id, week_no, completed_cnt, base_points, bonus_points, total_points, final_rank)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        standingId,
        leagueId,
        row.user_id,
        endingWeek,
        row.completed_cnt,
        row.base_points,
        row.bonus_points,
        row.total_points,
        row.final_rank
      ]
    );
    archivedRecords.push({ standing_id: standingId, ...row });
  }

  // Archive challenges of the ending week
  await execute(
    `UPDATE CHALLENGE SET status = 'ARCHIVED' WHERE league_id = ? AND week_no = ?`,
    [leagueId, endingWeek]
  );

  // Advance league to next week round
  const nextWeek = endingWeek + 1;
  await execute(
    `UPDATE LEAGUE SET current_week_no = ?, updated_at = CURRENT_TIMESTAMP WHERE league_id = ?`,
    [nextWeek, leagueId]
  );

  return {
    archived_week_no: endingWeek,
    new_active_week_no: nextWeek,
    single_winner: result.standings[0] || null,
    archived_standings: archivedRecords
  };
}

module.exports = {
  BASE_POINTS,
  BONUSES,
  computeWeeklyStandings,
  archiveAndResetWeek
};
