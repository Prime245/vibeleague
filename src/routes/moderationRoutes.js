const express = require('express');
const { query, queryOne, execute } = require('../config/database');
const { authenticateJWT, requireAdmin } = require('../middleware/auth');
const { classifyAttemptAuthenticity } = require('../services/AIIntegrationService');

const router = express.Router();

/**
 * Platform Moderation & Pre-trained AI Verification Routes (FR-14, UC-09 + Sir's Handwritten AI Flow)
 * - GET    /api/moderation/queue                (Admin queue of reported/AI-flagged entries and comments)
 * - POST   /api/moderation/entries/:eid/report  (Any member can report a policy-violating entry)
 * - POST   /api/moderation/classify-proof       (On-demand Pre-trained AI Fake vs. Real proof check)
 * - DELETE /api/moderation/entries/:eid         (Admin removes policy-violating or FAKE entry)
 * - DELETE /api/moderation/comments/:cid        (Admin removes policy-violating comment)
 */

// POST /api/moderation/classify-proof (Sir's Handwritten Flow: Challenges -> Attempt -> Pre-trained AI -> Fake or Real Classify)
router.post('/classify-proof', authenticateJWT, async (req, res, next) => {
  try {
    const { proof_url = '', activity_log = '', caption = '', type = 'OUTFIT', outfitItemsCount = 0 } = req.body;
    const verdict = classifyAttemptAuthenticity({
      proof_url,
      activity_log,
      caption,
      type,
      outfitItemsCount
    });
    res.json({
      success: true,
      message: `Pre-trained AI Model classified proof as ${verdict.label}.`,
      classification: verdict
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/moderation/entries/:eid/report
router.post('/entries/:eid/report', authenticateJWT, async (req, res, next) => {
  try {
    const entry = await queryOne('SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ?', [
      req.params.eid
    ]);
    if (!entry) {
      return res.status(404).json({ success: false, error: 'Challenge entry not found.' });
    }
    await execute(
      `UPDATE CHALLENGE_ENTRY SET is_reported = 1, status = 'FLAGGED', updated_at = CURRENT_TIMESTAMP WHERE entry_id = ?`,
      [req.params.eid]
    );
    const updated = await queryOne('SELECT * FROM CHALLENGE_ENTRY WHERE entry_id = ?', [
      req.params.eid
    ]);
    res.json({
      success: true,
      message: 'Submission reported and added to Administrator moderation queue.',
      entry: updated
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/moderation/queue (FR-14: Administrator Moderation Queue)
router.get('/queue', authenticateJWT, requireAdmin, async (req, res, next) => {
  try {
    const flaggedEntries = await query(
      `SELECT e.*, u.username, u.full_name, c.title AS challenge_title
       FROM CHALLENGE_ENTRY e
       JOIN USER_PROFILE u ON u.user_id = e.user_id
       JOIN CHALLENGE c ON c.challenge_id = e.challenge_id
       WHERE e.is_reported = 1 OR e.status = 'FLAGGED' OR e.ai_authenticity_label != 'REAL'
       ORDER BY e.updated_at DESC`
    );

    const flaggedComments = await query(
      `SELECT cm.*, u.username, u.full_name
       FROM COMMENT cm
       JOIN USER_PROFILE u ON u.user_id = cm.author_id
       WHERE cm.is_reported = 1
       ORDER BY cm.updated_at DESC`
    );

    res.json({
      success: true,
      flagged_entries_count: flaggedEntries.length,
      flagged_comments_count: flaggedComments.length,
      flagged_entries: flaggedEntries,
      flagged_comments: flaggedComments
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/moderation/entries/:eid (FR-14: Admin removes policy-violating submission)
router.delete('/entries/:eid', authenticateJWT, requireAdmin, async (req, res, next) => {
  try {
    await execute(
      `UPDATE CHALLENGE_ENTRY SET status = 'REMOVED', pts = 0, updated_at = CURRENT_TIMESTAMP WHERE entry_id = ?`,
      [req.params.eid]
    );
    res.json({
      success: true,
      message: 'Flagged challenge entry removed by Administrator (FR-14).'
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/moderation/comments/:cid (FR-14: Admin removes policy-violating comment)
router.delete('/comments/:cid', authenticateJWT, requireAdmin, async (req, res, next) => {
  try {
    await execute('DELETE FROM COMMENT WHERE comment_id = ?', [req.params.cid]);
    res.json({
      success: true,
      message: 'Flagged comment removed by Administrator (FR-14).'
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
