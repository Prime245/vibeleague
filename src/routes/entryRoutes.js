const express = require('express');
const { query, queryOne, execute } = require('../config/database');
const { generateId } = require('../utils/security');
const { authenticateJWT } = require('../middleware/auth');
const { classifyAttemptAuthenticity } = require('../services/AIIntegrationService');

const router = express.Router();

/**
 * Helper to verify that the logged-in user is an ACTIVE member of the league
 * that owns a given challenge or entry (NFR-02 Privacy & Access Control Guard).
 */
async function verifyChallengeLeagueMembership(challengeId, user) {
  const challenge = await queryOne('SELECT * FROM CHALLENGE WHERE challenge_id = ?', [
    challengeId
  ]);
  if (!challenge) {
    return { error: 'Challenge not found.', status: 404 };
  }
  const membership = await queryOne(
    `SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    [challenge.league_id, user.user_id]
  );
  if (!membership && user.role !== 'ADMIN') {
    return {
      error:
        'Forbidden (NFR-02 Privacy Guard): Only active members of this private league can access or submit challenge entries.',
      status: 403
    };
  }
  return { challenge, membership };
}

function isPastDeadline(challenge) {
  if (['LOCKED', 'ARCHIVED'].includes(challenge.status)) return true;
  if (challenge.deadline) {
    const dl = new Date(challenge.deadline).getTime();
    if (!Number.isNaN(dl) && Date.now() > dl) return true;
  }
  return false;
}

/**
 * ============================================================================
 * CRUD #8: Challenge Entries (/api/challenges/:id/entries) - FR-09, UC-04, Table 10
 * + Sir's Handwritten Requirement on Deliverable 1 Page 3:
 *   Challenges -> Attempt -> Pre-trained Model AI -> Fake or Real Classify
 *
 * Supported operations:
 * - GET    /api/challenges/:id/entries        (View all entries for a challenge)
 * - POST   /api/challenges/:id/entries        (Submit workout proof or outfit photo + run Pre-trained AI Fake/Real classifier)
 * - PUT    /api/challenges/:id/entries/:eid   (Revise entry before Sunday 23:59 deadline)
 * - DELETE /api/challenges/:id/entries/:eid   (Withdraw entry before Sunday 23:59 deadline)
 * ============================================================================
 */

// GET /api/challenges/:id/entries
router.get('/challenges/:id/entries', authenticateJWT, async (req, res, next) => {
  try {
    const check = await verifyChallengeLeagueMembership(req.params.id, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }

    const entries = await query(
      `SELECT e.*, u.username, u.full_name,
              o.title AS outfit_title,
              (SELECT COUNT(*) FROM RATING r WHERE r.entry_id = e.entry_id) AS vote_count,
              (SELECT COUNT(*) FROM COMMENT cm WHERE cm.entry_id = e.entry_id) AS comment_count
       FROM CHALLENGE_ENTRY e
       JOIN USER_PROFILE u ON u.user_id = e.user_id
       LEFT JOIN OUTFIT o ON o.outfit_id = e.outfit_id
       WHERE e.challenge_id = ? AND e.status != 'REMOVED'
       ORDER BY e.submitted_at DESC`,
      [req.params.id]
    );

    res.json({
      success: true,
      challenge: check.challenge,
      count: entries.length,
      entries
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/challenges/:id/entries (UC-04 + Pre-trained AI Fake/Real Proof Classification)
router.post('/challenges/:id/entries', authenticateJWT, async (req, res, next) => {
  try {
    const challengeId = req.params.id;
    const check = await verifyChallengeLeagueMembership(challengeId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    const { challenge } = check;

    if (isPastDeadline(challenge)) {
      return res.status(409).json({
        success: false,
        error:
          'Deadline Passed (UC-04 Extension 4b): Weekly round has closed at Sunday 23:59; new submissions are locked.'
      });
    }

    const existing = await queryOne(
      'SELECT * FROM CHALLENGE_ENTRY WHERE challenge_id = ? AND user_id = ?',
      [challengeId, req.user.user_id]
    );
    if (existing) {
      return res.status(409).json({
        success: false,
        error:
          'You already have an entry for this challenge. Use PUT /api/challenges/:id/entries/:eid to revise it before Sunday 23:59.'
      });
    }

    const { outfit_id = null, proof_url = '', activity_log = '', caption = '' } = req.body;

    // Count linked closet items if outfit_id is provided
    let outfitItemsCount = 0;
    if (outfit_id) {
      const cntRow = await queryOne(
        'SELECT COUNT(*) AS cnt FROM OUTFIT_ITEM WHERE outfit_id = ?',
        [outfit_id]
      );
      outfitItemsCount = Number(cntRow?.cnt || 0);
    }

    // Run Pre-trained AI Fake vs. Real Proof Classifier (Sir's Handwritten Flow)
    const aiVerdict = classifyAttemptAuthenticity({
      proof_url,
      activity_log,
      caption,
      type: challenge.type,
      outfitItemsCount
    });

    const entryId = generateId();
    const initialPts = aiVerdict.isAuthentic ? Number(challenge.base_points || 10) : 0;
    const isReported = aiVerdict.AutoReportForModeration ? 1 : 0;

    await execute(
      `INSERT INTO CHALLENGE_ENTRY
        (entry_id, challenge_id, user_id, outfit_id, proof_url, activity_log, caption, status, pts, is_reported, ai_authenticity_label, ai_authenticity_score, ai_model_used)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entryId,
        challengeId,
        req.user.user_id,
        outfit_id || null,
        proof_url || `/uploads/entries/${entryId}.jpg`,
        activity_log,
        caption,
        aiVerdict.recommendedStatus,
        initialPts,
        isReported,
        aiVerdict.label,
        aiVerdict.confidence,
        aiVerdict.model
      ]
    );

    const created = await queryOne('SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ?', [entryId]);
    res.status(201).json({
      success: true,
      message:
        aiVerdict.label === 'REAL'
          ? 'Challenge entry submitted, verified as REAL by Pre-trained AI Classifier, and opened for peer voting.'
          : `Challenge entry submitted but flagged as ${aiVerdict.label} by Pre-trained AI Classifier for moderator review.`,
      ratingsOpen: challenge.type === 'OUTFIT' && aiVerdict.label === 'REAL',
      ai_authenticity_classification: aiVerdict,
      entry: created
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/challenges/:id/entries/:eid (Revise entry before Sunday 23:59 deadline - UC-04 4a)
router.put('/challenges/:id/entries/:eid', authenticateJWT, async (req, res, next) => {
  try {
    const { id: challengeId, eid: entryId } = req.params;
    const check = await verifyChallengeLeagueMembership(challengeId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    const { challenge } = check;

    if (isPastDeadline(challenge)) {
      return res.status(409).json({
        success: false,
        error: 'Deadline Passed: Cannot revise challenge entry after Sunday 23:59 close.'
      });
    }

    const existing = await queryOne(
      'SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ? AND challenge_id = ?',
      [entryId, challengeId]
    );
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Challenge entry not found.' });
    }
    if (existing.user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only revise your own challenge entry.'
      });
    }

    const {
      outfit_id = existing.outfit_id,
      proof_url = existing.proof_url,
      activity_log = existing.activity_log,
      caption = existing.caption
    } = req.body;

    const aiVerdict = classifyAttemptAuthenticity({
      proof_url,
      activity_log,
      caption,
      type: challenge.type,
      outfitItemsCount: outfit_id ? 3 : 0
    });

    await execute(
      `UPDATE CHALLENGE_ENTRY
       SET outfit_id = ?, proof_url = ?, activity_log = ?, caption = ?,
           status = ?, pts = ?, is_reported = ?,
           ai_authenticity_label = ?, ai_authenticity_score = ?, updated_at = CURRENT_TIMESTAMP
       WHERE entry_id = ?`,
      [
        outfit_id,
        proof_url,
        activity_log,
        caption,
        aiVerdict.recommendedStatus,
        aiVerdict.isAuthentic ? Number(challenge.base_points || 10) : 0,
        aiVerdict.AutoReportForModeration ? 1 : 0,
        aiVerdict.label,
        aiVerdict.confidence,
        entryId
      ]
    );

    const updated = await queryOne('SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ?', [entryId]);
    res.json({
      success: true,
      message: 'Challenge entry revised before Sunday 23:59 deadline.',
      ai_authenticity_classification: aiVerdict,
      entry: updated
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/challenges/:id/entries/:eid (Withdraw entry before Sunday 23:59 deadline - UC-04 4a)
router.delete('/challenges/:id/entries/:eid', authenticateJWT, async (req, res, next) => {
  try {
    const { id: challengeId, eid: entryId } = req.params;
    const check = await verifyChallengeLeagueMembership(challengeId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    if (isPastDeadline(check.challenge) && req.user.role !== 'ADMIN') {
      return res.status(409).json({
        success: false,
        error: 'Deadline Passed: Cannot withdraw challenge entry after Sunday 23:59 close.'
      });
    }

    const existing = await queryOne(
      'SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ? AND challenge_id = ?',
      [entryId, challengeId]
    );
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Challenge entry not found.' });
    }
    if (existing.user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only withdraw your own challenge entry.'
      });
    }

    await execute('DELETE FROM CHALLENGE_ENTRY WHERE entry_id = ?', [entryId]);
    res.json({
      success: true,
      message: 'Challenge entry withdrawn.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * ============================================================================
 * CRUD #9: Ratings (/api/entries/:eid/ratings) - FR-10, UC-05, NFR-05, Table 10
 * - Enforces 1 single vote per friend per outfit entry: UNIQUE(entry_id, voter_id)
 * - Strictly blocks self-voting (voter_id != entry.user_id)
 * - Blocks voting on FITNESS challenges (fitness challenges use completion rules, not appearance voting)
 * - Locks votes after Sunday 23:59 deadline
 * ============================================================================
 */

async function loadEntryAndVerifyMember(entryId, user) {
  const entry = await queryOne('SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ?', [entryId]);
  if (!entry) return { error: 'Challenge entry not found.', status: 404 };
  const challenge = await queryOne('SELECT * FROM CHALLENGE WHERE challenge_id = ?', [
    entry.challenge_id
  ]);
  const membership = await queryOne(
    `SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    [challenge.league_id, user.user_id]
  );
  if (!membership && user.role !== 'ADMIN') {
    return {
      error: 'Forbidden (NFR-02): Only active members of the same private league can view or rate entries.',
      status: 403
    };
  }
  return { entry, challenge, membership };
}

// GET /api/entries/:eid/ratings
router.get('/entries/:eid/ratings', authenticateJWT, async (req, res, next) => {
  try {
    const check = await loadEntryAndVerifyMember(req.params.eid, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }

    const ratings = await query(
      `SELECT r.*, u.username, u.full_name
       FROM RATING r
       JOIN USER_PROFILE u ON u.user_id = r.voter_id
       WHERE r.entry_id = ?
       ORDER BY r.created_at DESC`,
      [req.params.eid]
    );

    res.json({
      success: true,
      entry_id: req.params.eid,
      total_votes: ratings.length,
      ratings
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/entries/:eid/ratings (Cast 1 peer vote on an outfit submission - FR-10, UC-05, NFR-05)
router.post('/entries/:eid/ratings', authenticateJWT, async (req, res, next) => {
  try {
    const entryId = req.params.eid;
    const check = await loadEntryAndVerifyMember(entryId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    const { entry, challenge } = check;

    // 1. Block self-voting (FR-10, UC-05 3a, NFR-05)
    if (entry.user_id === req.user.user_id) {
      return res.status(403).json({
        success: false,
        error: 'Self-Vote Blocked (FR-10 / NFR-05): Cannot vote on your own entry.'
      });
    }

    // 2. Only OUTFIT challenges use peer voting (Section 1: Fitness challenges use completion rules rather than appearance voting)
    if (challenge.type !== 'OUTFIT') {
      return res.status(400).json({
        success: false,
        error: 'Peer rating is only enabled for OUTFIT styling challenges. Fitness challenges are scored by completion rules.'
      });
    }

    // 3. Check Sunday 23:59 deadline lock (UC-05 3b)
    if (isPastDeadline(challenge)) {
      return res.status(409).json({
        success: false,
        error: 'Round Closed (UC-05 3b): Voting is locked after the Sunday 23:59 deadline.'
      });
    }

    // 4. Enforce 1 vote per friend per entry (NFR-05 UNIQUE(entry_id, voter_id))
    const existingVote = await queryOne(
      'SELECT * FROM RATING WHERE entry_id = ? AND voter_id = ?',
      [entryId, req.user.user_id]
    );
    if (existingVote) {
      return res.status(409).json({
        success: false,
        error: 'Duplicate Vote Blocked (NFR-05): Each member gets strictly 1 vote per entry.'
      });
    }

    const ratingId = generateId();
    await execute(
      `INSERT INTO RATING (rating_id, entry_id, voter_id, score_value)
       VALUES (?, ?, ?, 1)`,
      [ratingId, entryId, req.user.user_id]
    );

    const created = await queryOne('SELECT * FROM RATING WHERE rating_id = ?', [ratingId]);
    const totalRow = await queryOne(
      'SELECT COUNT(*) AS cnt FROM RATING WHERE entry_id = ?',
      [entryId]
    );

    res.status(201).json({
      success: true,
      message: 'Peer outfit vote recorded (1 vote/friend verified, no self-voting).',
      total_votes: Number(totalRow?.cnt || 1),
      rating: created
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/entries/:eid/ratings (Change/re-confirm vote before round close - Table 10)
router.put('/entries/:eid/ratings', authenticateJWT, async (req, res, next) => {
  try {
    const entryId = req.params.eid;
    const check = await loadEntryAndVerifyMember(entryId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    if (isPastDeadline(check.challenge)) {
      return res.status(409).json({
        success: false,
        error: 'Round Closed: Cannot modify rating after Sunday 23:59.'
      });
    }

    const existingVote = await queryOne(
      'SELECT * FROM RATING WHERE entry_id = ? AND voter_id = ?',
      [entryId, req.user.user_id]
    );
    if (!existingVote) {
      return res.status(404).json({
        success: false,
        error: 'No existing vote found to update.'
      });
    }

    await execute(
      `UPDATE RATING SET score_value = 1, updated_at = CURRENT_TIMESTAMP WHERE rating_id = ?`,
      [existingVote.rating_id]
    );
    const updated = await queryOne('SELECT * FROM RATING WHERE rating_id = ?', [
      existingVote.rating_id
    ]);
    res.json({
      success: true,
      message: 'Rating updated before round close.',
      rating: updated
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/entries/:eid/ratings (Withdraw vote before Sunday 23:59 close - FR-10)
router.delete('/entries/:eid/ratings', authenticateJWT, async (req, res, next) => {
  try {
    const entryId = req.params.eid;
    const check = await loadEntryAndVerifyMember(entryId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    if (isPastDeadline(check.challenge)) {
      return res.status(409).json({
        success: false,
        error: 'Round Closed: Cannot withdraw vote after Sunday 23:59.'
      });
    }

    await execute('DELETE FROM RATING WHERE entry_id = ? AND voter_id = ?', [
      entryId,
      req.user.user_id
    ]);
    res.json({
      success: true,
      message: 'Vote withdrawn before round close.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * ============================================================================
 * CRUD #10: Comments (/api/entries/:eid/comments) - FR-11, FR-14, Table 10
 * - GET    /api/entries/:eid/comments       (View comments inside private league)
 * - POST   /api/entries/:eid/comments       (Post supportive comment on entry)
 * - PUT    /api/entries/:eid/comments/:cid  (Edit own comment or report for moderation)
 * - DELETE /api/entries/:eid/comments/:cid  (Remove own comment or Admin moderation removal)
 * ============================================================================
 */

router.get('/entries/:eid/comments', authenticateJWT, async (req, res, next) => {
  try {
    const check = await loadEntryAndVerifyMember(req.params.eid, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }

    const comments = await query(
      `SELECT cm.*, u.username, u.full_name
       FROM COMMENT cm
       JOIN USER_PROFILE u ON u.user_id = cm.author_id
       WHERE cm.entry_id = ?
       ORDER BY cm.created_at ASC`,
      [req.params.eid]
    );

    res.json({
      success: true,
      entry_id: req.params.eid,
      count: comments.length,
      comments
    });
  } catch (err) {
    next(err);
  }
});

router.post('/entries/:eid/comments', authenticateJWT, async (req, res, next) => {
  try {
    const check = await loadEntryAndVerifyMember(req.params.eid, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }

    const { content } = req.body;
    if (!content || !String(content).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Comment content is required.'
      });
    }

    const commentId = generateId();
    await execute(
      `INSERT INTO COMMENT (comment_id, entry_id, author_id, content, is_reported)
       VALUES (?, ?, ?, ?, 0)`,
      [commentId, req.params.eid, req.user.user_id, content.trim()]
    );

    const created = await queryOne('SELECT * FROM COMMENT WHERE comment_id = ?', [commentId]);
    res.status(201).json({
      success: true,
      message: 'Comment posted to league entry.',
      comment: created
    });
  } catch (err) {
    next(err);
  }
});

router.put('/entries/:eid/comments/:cid', authenticateJWT, async (req, res, next) => {
  try {
    const { eid: entryId, cid: commentId } = req.params;
    const check = await loadEntryAndVerifyMember(entryId, req.user);
    if (check.error) {
      return res.status(check.status).json({ success: false, error: check.error });
    }

    const existing = await queryOne(
      'SELECT * FROM COMMENT WHERE comment_id = ? AND entry_id = ?',
      [commentId, entryId]
    );
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Comment not found.' });
    }

    // Allow any league member to report a comment (is_reported = 1), but only author/admin can edit content
    if (req.body.is_reported !== undefined && req.body.content === undefined) {
      await execute(
        `UPDATE COMMENT SET is_reported = ?, updated_at = CURRENT_TIMESTAMP WHERE comment_id = ?`,
        [req.body.is_reported ? 1 : 0, commentId]
      );
      const reported = await queryOne('SELECT * FROM COMMENT WHERE comment_id = ?', [commentId]);
      return res.json({
        success: true,
        message: 'Comment flagged for Administrator moderation queue.',
        comment: reported
      });
    }

    if (existing.author_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden (FR-11): Only the comment author can edit their comment.'
      });
    }

    const { content = existing.content } = req.body;
    await execute(
      `UPDATE COMMENT SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE comment_id = ?`,
      [content.trim(), commentId]
    );

    const updated = await queryOne('SELECT * FROM COMMENT WHERE comment_id = ?', [commentId]);
    res.json({
      success: true,
      message: 'Comment updated.',
      comment: updated
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/entries/:eid/comments/:cid', authenticateJWT, async (req, res, next) => {
  try {
    const { eid: entryId, cid: commentId } = req.params;
    const existing = await queryOne(
      'SELECT * FROM COMMENT WHERE comment_id = ? AND entry_id = ?',
      [commentId, entryId]
    );
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Comment not found.' });
    }

    if (existing.author_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Only the comment author or a Platform Administrator can delete this comment.'
      });
    }

    await execute('DELETE FROM COMMENT WHERE comment_id = ?', [commentId]);
    res.json({
      success: true,
      message: 'Comment deleted.'
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
