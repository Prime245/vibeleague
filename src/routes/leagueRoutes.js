const express = require('express');
const { query, queryOne, execute } = require('../config/database');
const { generateId } = require('../utils/security');
const {
  authenticateJWT,
  requireLeagueMember,
  requireLeagueOrganizer
} = require('../middleware/auth');
const {
  computeWeeklyStandings,
  archiveAndResetWeek
} = require('../services/ScoringEngineService');
const { generateChallengeDraft } = require('../services/AIIntegrationService');

const router = express.Router();

/**
 * CRUD #3: Leagues (/api/leagues) - FR-03, UC-01, Table 10
 * CRUD #4: Memberships (/api/leagues/:id/members) - FR-04, Table 10
 * CRUD #7: Challenges (/api/leagues/:id/challenges) - FR-08, UC-03, Table 10
 * + Weekly Leaderboard & Sunday 23:59 Archive (FR-12, UC-06)
 */

// GET /api/leagues (List leagues where current user is an active or invited member)
router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const leagues = await query(
      `SELECT l.*, m.role AS my_role, m.status AS my_membership_status,
              u.full_name AS organizer_name
       FROM LEAGUE l
       JOIN MEMBERSHIP m ON m.league_id = l.league_id
       JOIN USER_PROFILE u ON u.user_id = l.organizer_id
       WHERE m.user_id = ? AND m.status IN ('ACTIVE', 'INVITED')
       ORDER BY l.created_at DESC`,
      [req.user.user_id]
    );
    res.json({ success: true, count: leagues.length, leagues });
  } catch (err) {
    next(err);
  }
});

// POST /api/leagues (UC-01: Create and Configure Private League)
router.post('/', authenticateJWT, async (req, res, next) => {
  try {
    const {
      name,
      description = '',
      is_private = true,
      reset_day = 'SUN_2359',
      invited_friend_ids = []
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Valid league name is required (UC-01 Extension 3a).'
      });
    }

    const leagueId = generateId();
    await execute(
      `INSERT INTO LEAGUE (league_id, organizer_id, name, description, is_private, reset_day, status, current_week_no)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 1)`,
      [
        leagueId,
        req.user.user_id,
        name.trim(),
        description,
        is_private ? 1 : 0,
        reset_day || 'SUN_2359'
      ]
    );

    // Creator automatically becomes League Organizer with ACTIVE status (FR-03, UC-01)
    const organizerMembershipId = generateId();
    await execute(
      `INSERT INTO MEMBERSHIP (membership_id, league_id, user_id, role, status)
       VALUES (?, ?, ?, 'ORGANIZER', 'ACTIVE')`,
      [organizerMembershipId, leagueId, req.user.user_id]
    );

    // Invite selected friends if provided (UC-01 Step 3 & 4)
    const invitedMemberships = [];
    if (Array.isArray(invited_friend_ids)) {
      for (const friendId of invited_friend_ids) {
        if (friendId && friendId !== req.user.user_id) {
          const memId = generateId();
          try {
            await execute(
              `INSERT INTO MEMBERSHIP (membership_id, league_id, user_id, role, status)
               VALUES (?, ?, ?, 'MEMBER', 'INVITED')`,
              [memId, leagueId, friendId]
            );
            invitedMemberships.push({ membership_id: memId, user_id: friendId, status: 'INVITED' });
          } catch (_) {
            // Skip duplicate or non-existent user
          }
        }
      }
    }

    const league = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
    res.status(201).json({
      success: true,
      message: 'Private league created; creator assigned ORGANIZER role with Sunday 23:59 reset.',
      league,
      organizer_membership_id: organizerMembershipId,
      invited_friends: invitedMemberships
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/leagues/:id (League Dashboard: standings, active challenges, friends feed - Figure 1)
router.get('/:id', authenticateJWT, requireLeagueMember, async (req, res, next) => {
  try {
    const leagueId = req.params.id;
    const league = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
    if (!league) {
      return res.status(404).json({ success: false, error: 'League not found.' });
    }

    const members = await query(
      `SELECT m.membership_id, m.user_id, m.role, m.status, m.joined_at,
              u.username, u.full_name, u.city
       FROM MEMBERSHIP m
       JOIN USER_PROFILE u ON u.user_id = m.user_id
       WHERE m.league_id = ?`,
      [leagueId]
    );

    const challenges = await query(
      `SELECT * FROM CHALLENGE WHERE league_id = ? ORDER BY week_no DESC, created_at DESC`,
      [leagueId]
    );

    const feedEntries = await query(
      `SELECT e.*, c.title AS challenge_title, c.type AS challenge_type,
              u.username, u.full_name,
              (SELECT COUNT(*) FROM RATING r WHERE r.entry_id = e.entry_id) AS vote_count,
              (SELECT COUNT(*) FROM COMMENT cm WHERE cm.entry_id = e.entry_id) AS comment_count
       FROM CHALLENGE_ENTRY e
       JOIN CHALLENGE c ON c.challenge_id = e.challenge_id
       JOIN USER_PROFILE u ON u.user_id = e.user_id
       WHERE c.league_id = ? AND e.status != 'REMOVED'
       ORDER BY e.submitted_at DESC`,
      [leagueId]
    );

    const standingsReport = await computeWeeklyStandings(leagueId, league.current_week_no);

    res.json({
      success: true,
      league,
      members,
      weekly_standing: standingsReport.standings,
      active_challenges: challenges.filter((c) => c.status === 'ACTIVE'),
      all_challenges: challenges,
      friends_feed: feedEntries
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/leagues/:id (Configure league name, description, privacy, reset_day)
router.put('/:id', authenticateJWT, requireLeagueOrganizer, async (req, res, next) => {
  try {
    const leagueId = req.params.id;
    const existing = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'League not found.' });
    }

    const {
      name = existing.name,
      description = existing.description,
      is_private = Boolean(existing.is_private),
      reset_day = existing.reset_day
    } = req.body;

    await execute(
      `UPDATE LEAGUE
       SET name = ?, description = ?, is_private = ?, reset_day = ?, updated_at = CURRENT_TIMESTAMP
       WHERE league_id = ?`,
      [name, description, is_private ? 1 : 0, reset_day, leagueId]
    );

    const updated = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
    res.json({
      success: true,
      message: 'League configuration updated.',
      league: updated
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/leagues/:id/close (Close a private league - FR-03, Table 10)
router.patch('/:id/close', authenticateJWT, requireLeagueOrganizer, async (req, res, next) => {
  try {
    const leagueId = req.params.id;
    await execute(
      `UPDATE LEAGUE SET status = 'CLOSED', updated_at = CURRENT_TIMESTAMP WHERE league_id = ?`,
      [leagueId]
    );
    const updated = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
    res.json({
      success: true,
      message: 'League closed successfully.',
      league: updated
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/leagues/:id
router.delete('/:id', authenticateJWT, requireLeagueOrganizer, async (req, res, next) => {
  try {
    await execute('DELETE FROM LEAGUE WHERE league_id = ?', [req.params.id]);
    res.json({ success: true, message: 'League deleted.' });
  } catch (err) {
    next(err);
  }
});

/**
 * ============================================================================
 * CRUD #4: Memberships (/api/leagues/:id/members) - FR-04, Table 10
 * - GET    /api/leagues/:id/members            (View league members)
 * - POST   /api/leagues/:id/members/invite     (Invite user to private league)
 * - PUT    /api/leagues/:id/members/join       (Accept invite & join league)
 * - PATCH  /api/leagues/:id/members/:uid/role  (Manage member role: ORGANIZER / MEMBER)
 * - DELETE /api/leagues/:id/members/leave      (Leave league or remove member)
 * ============================================================================
 */

router.get('/:id/members', authenticateJWT, requireLeagueMember, async (req, res, next) => {
  try {
    const members = await query(
      `SELECT m.*, u.username, u.full_name, u.city
       FROM MEMBERSHIP m
       JOIN USER_PROFILE u ON u.user_id = m.user_id
       WHERE m.league_id = ?`,
      [req.params.id]
    );
    res.json({ success: true, count: members.length, members });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/members/invite', authenticateJWT, requireLeagueMember, async (req, res, next) => {
  try {
    const leagueId = req.params.id;
    const { user_id, username } = req.body;
    let targetUserId = user_id;

    if (!targetUserId && username) {
      const found = await queryOne('SELECT user_id FROM USER_PROFILE WHERE username = ?', [
        username.trim()
      ]);
      if (found) targetUserId = found.user_id;
    }

    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        error: 'user_id or username is required to invite a member.'
      });
    }

    const existing = await queryOne(
      'SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ?',
      [leagueId, targetUserId]
    );

    if (existing && existing.status === 'ACTIVE') {
      return res.status(409).json({
        success: false,
        error: 'User is already an ACTIVE member of this league.'
      });
    }

    if (existing) {
      await execute(
        `UPDATE MEMBERSHIP SET status = 'INVITED', joined_at = CURRENT_TIMESTAMP WHERE membership_id = ?`,
        [existing.membership_id]
      );
      const updated = await queryOne('SELECT * FROM MEMBERSHIP WHERE membership_id = ?', [
        existing.membership_id
      ]);
      return res.status(201).json({
        success: true,
        message: 'League invitation re-sent.',
        membership: updated
      });
    }

    const membershipId = generateId();
    await execute(
      `INSERT INTO MEMBERSHIP (membership_id, league_id, user_id, role, status)
       VALUES (?, ?, ?, 'MEMBER', 'INVITED')`,
      [membershipId, leagueId, targetUserId]
    );
    const created = await queryOne('SELECT * FROM MEMBERSHIP WHERE membership_id = ?', [
      membershipId
    ]);
    res.status(201).json({
      success: true,
      message: 'Member invited to private league.',
      membership: created
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/members/join', authenticateJWT, async (req, res, next) => {
  try {
    const leagueId = req.params.id;
    const { action = 'ACCEPT' } = req.body; // ACCEPT or DECLINE
    const existing = await queryOne(
      'SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ?',
      [leagueId, req.user.user_id]
    );

    if (!existing) {
      return res.status(403).json({
        success: false,
        error: 'Private League Guard: You must hold an invitation to join this private league.'
      });
    }

    const newStatus = String(action).toUpperCase() === 'DECLINE' ? 'DECLINED' : 'ACTIVE';
    await execute(
      `UPDATE MEMBERSHIP SET status = ?, joined_at = CURRENT_TIMESTAMP WHERE membership_id = ?`,
      [newStatus, existing.membership_id]
    );
    const updated = await queryOne('SELECT * FROM MEMBERSHIP WHERE membership_id = ?', [
      existing.membership_id
    ]);

    res.json({
      success: true,
      message:
        newStatus === 'ACTIVE'
          ? 'Joined private league as an ACTIVE member.'
          : 'Invitation declined (UC-01 Extension 4a).',
      membership: updated
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/members/:uid/role',
  authenticateJWT,
  requireLeagueOrganizer,
  async (req, res, next) => {
    try {
      const { id: leagueId, uid: targetUserId } = req.params;
      const { role } = req.body;
      if (!['ORGANIZER', 'MEMBER'].includes(role)) {
        return res.status(400).json({
          success: false,
          error: 'role must be ORGANIZER or MEMBER.'
        });
      }

      const existing = await queryOne(
        'SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ?',
        [leagueId, targetUserId]
      );
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Membership record not found.' });
      }

      await execute(`UPDATE MEMBERSHIP SET role = ? WHERE membership_id = ?`, [
        role,
        existing.membership_id
      ]);
      const updated = await queryOne('SELECT * FROM MEMBERSHIP WHERE membership_id = ?', [
        existing.membership_id
      ]);
      res.json({
        success: true,
        message: `Member role updated to ${role}.`,
        membership: updated
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/members/leave', authenticateJWT, async (req, res, next) => {
  try {
    const leagueId = req.params.id;
    const targetUserId = req.body.user_id || req.user.user_id;

    if (targetUserId !== req.user.user_id) {
      // Only organizer can remove another user
      const org = await queryOne(
        'SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ? AND role = ? AND status = ?',
        [leagueId, req.user.user_id, 'ORGANIZER', 'ACTIVE']
      );
      if (!org && req.user.role !== 'ADMIN') {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Only a League Organizer can remove other members.'
        });
      }
    }

    await execute(
      `UPDATE MEMBERSHIP SET status = 'LEFT' WHERE league_id = ? AND user_id = ?`,
      [leagueId, targetUserId]
    );
    res.json({
      success: true,
      message: 'Membership status updated to LEFT.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * ============================================================================
 * CRUD #7: Challenges (/api/leagues/:id/challenges) - FR-08, UC-03, Table 10
 * - GET    /api/leagues/:id/challenges              (List weekly challenges)
 * - POST   /api/leagues/:id/challenges              (Publish rules or request AI draft)
 * - PUT    /api/leagues/:id/challenges/:cid         (Edit rules before round start; blocks if ACTIVE/LOCKED)
 * - PATCH  /api/leagues/:id/challenges/:cid/archive (Archive completed challenge)
 * - DELETE /api/leagues/:id/challenges/:cid         (Delete draft challenge)
 * ============================================================================
 */

router.get('/:id/challenges', authenticateJWT, requireLeagueMember, async (req, res, next) => {
  try {
    const challenges = await query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM CHALLENGE_ENTRY e WHERE e.challenge_id = c.challenge_id AND e.status != 'REMOVED') AS entries_count
       FROM CHALLENGE c
       WHERE c.league_id = ?
       ORDER BY c.week_no DESC, c.created_at DESC`,
      [req.params.id]
    );
    res.json({ success: true, count: challenges.length, challenges });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/challenges',
  authenticateJWT,
  requireLeagueOrganizer,
  async (req, res, next) => {
    try {
      const leagueId = req.params.id;
      const league = await queryOne('SELECT * FROM LEAGUE WHERE league_id = ?', [leagueId]);
      const weekNo = Number(req.body.week_no || league?.current_week_no || 1);

      // Optional AI Challenge Draft mode (UC-03 Step 2, FR-13)
      if (req.body.use_ai_draft && !req.body.title) {
        const draft = generateChallengeDraft(req.body.type || 'OUTFIT', weekNo);
        if (req.body.preview_only) {
          return res.json({
            success: true,
            message: 'Optional AI Service generated challenge draft for organizer review.',
            draft
          });
        }
        req.body.title = draft.title;
        req.body.type = draft.type;
        req.body.completion_rules = draft.completion_rules;
      }

      const {
        title,
        type,
        completion_rules,
        base_points = 10,
        status = 'ACTIVE',
        deadline
      } = req.body;

      if (!title || !type || !completion_rules) {
        return res.status(400).json({
          success: false,
          error: 'title, type (FITNESS or OUTFIT), and completion_rules are required.'
        });
      }

      const normalizedType = String(type).toUpperCase();
      if (!['FITNESS', 'OUTFIT'].includes(normalizedType)) {
        return res.status(400).json({
          success: false,
          error: 'Challenge type must be FITNESS or OUTFIT.'
        });
      }

      // Default deadline: upcoming Sunday 23:59:59 ISO string
      const defaultDeadline =
        deadline || new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

      const challengeId = generateId();
      await execute(
        `INSERT INTO CHALLENGE
          (challenge_id, league_id, title, type, completion_rules, base_points, week_no, status, deadline)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          challengeId,
          leagueId,
          title.trim(),
          normalizedType,
          completion_rules.trim(),
          Number(base_points || 10),
          weekNo,
          status,
          defaultDeadline
        ]
      );

      const created = await queryOne('SELECT * FROM CHALLENGE WHERE challenge_id = ?', [
        challengeId
      ]);
      res.status(201).json({
        success: true,
        message: `Weekly ${normalizedType} challenge published (${created.status}).`,
        challenge: created
      });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id/challenges/:cid',
  authenticateJWT,
  requireLeagueOrganizer,
  async (req, res, next) => {
    try {
      const { id: leagueId, cid: challengeId } = req.params;
      const challenge = await queryOne(
        'SELECT * FROM CHALLENGE WHERE challenge_id = ? AND league_id = ?',
        [challengeId, leagueId]
      );
      if (!challenge) {
        return res.status(404).json({ success: false, error: 'Challenge not found.' });
      }

      // FR-08 & UC-03 Extension 3a: Lock rule edits once round has started and entries exist or status is LOCKED/ARCHIVED
      const entryCountRow = await queryOne(
        'SELECT COUNT(*) AS cnt FROM CHALLENGE_ENTRY WHERE challenge_id = ?',
        [challengeId]
      );
      const hasEntries = Number(entryCountRow?.cnt || 0) > 0;

      if (
        ['LOCKED', 'ARCHIVED'].includes(challenge.status) ||
        (challenge.status === 'ACTIVE' && hasEntries && !req.body.allow_status_transition)
      ) {
        return res.status(409).json({
          success: false,
          error:
            'Rule Edit Locked (FR-08 / UC-03 3a): Cannot modify challenge rules after the round has started and entries are submitted.'
        });
      }

      const {
        title = challenge.title,
        completion_rules = challenge.completion_rules,
        status = challenge.status,
        deadline = challenge.deadline
      } = req.body;

      await execute(
        `UPDATE CHALLENGE SET title = ?, completion_rules = ?, status = ?, deadline = ? WHERE challenge_id = ?`,
        [title, completion_rules, status, deadline, challengeId]
      );

      const updated = await queryOne('SELECT * FROM CHALLENGE WHERE challenge_id = ?', [
        challengeId
      ]);
      res.json({
        success: true,
        message: 'Challenge updated.',
        challenge: updated
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/challenges/:cid/archive',
  authenticateJWT,
  requireLeagueOrganizer,
  async (req, res, next) => {
    try {
      const { id: leagueId, cid: challengeId } = req.params;
      await execute(
        `UPDATE CHALLENGE SET status = 'ARCHIVED' WHERE challenge_id = ? AND league_id = ?`,
        [challengeId, leagueId]
      );
      const updated = await queryOne('SELECT * FROM CHALLENGE WHERE challenge_id = ?', [
        challengeId
      ]);
      res.json({
        success: true,
        message: 'Challenge archived.',
        challenge: updated
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id/challenges/:cid',
  authenticateJWT,
  requireLeagueOrganizer,
  async (req, res, next) => {
    try {
      const { id: leagueId, cid: challengeId } = req.params;
      await execute('DELETE FROM CHALLENGE WHERE challenge_id = ? AND league_id = ?', [
        challengeId,
        leagueId
      ]);
      res.json({ success: true, message: 'Challenge removed.' });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * ============================================================================
 * Weekly Scoring, Live Leaderboard & Sunday 23:59 Archive (FR-12, UC-06)
 * - GET  /api/leagues/:id/leaderboard          (Compute live weekly standings + tie resolution)
 * - POST /api/leagues/:id/leaderboard/archive  (Trigger Sunday 23:59 calculation, archive & reset)
 * - GET  /api/leagues/:id/leaderboard/history  (View historical archived rounds)
 * ============================================================================
 */

router.get('/:id/leaderboard', authenticateJWT, requireLeagueMember, async (req, res, next) => {
  try {
    const weekNo = req.query.week_no ? Number(req.query.week_no) : null;
    const report = await computeWeeklyStandings(req.params.id, weekNo);
    res.json({
      success: true,
      ...report
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/leaderboard/archive',
  authenticateJWT,
  requireLeagueOrganizer,
  async (req, res, next) => {
    try {
      const result = await archiveAndResetWeek(req.params.id);
      res.json({
        success: true,
        message:
          'Sunday 23:59 Weekly Scoring & Archive completed (10 base pts + 5/3/1 outfit bonuses tallied, ties resolved, round advanced).',
        ...result
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/leaderboard/history',
  authenticateJWT,
  requireLeagueMember,
  async (req, res, next) => {
    try {
      const history = await query(
        `SELECT w.*, u.username, u.full_name
         FROM WEEKLY_STANDING_ARCHIVE w
         JOIN USER_PROFILE u ON u.user_id = w.user_id
         WHERE w.league_id = ?
         ORDER BY w.week_no DESC, w.final_rank ASC`,
        [req.params.id]
      );
      res.json({
        success: true,
        count: history.length,
        archived_standings: history
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
