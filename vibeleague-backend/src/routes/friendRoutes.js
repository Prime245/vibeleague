const express = require('express');
const { query, queryOne, execute } = require('../config/database');
const { generateId } = require('../utils/security');
const { authenticateJWT } = require('../middleware/auth');

const router = express.Router();

function parseInterests(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

/**
 * CRUD #2: Friend Connections (/api/friends) - FR-02, Table 10
 * + Sir's Handwritten Requirement on Deliverable 1:
 *   User -> Interests / Keywords -> Friends Suggest -> Group / League
 *
 * Supported operations:
 * - POST   /api/friends/invite       (Send friend invite -> PENDING)
 * - PUT    /api/friends/:id/accept   (Accept friend invite -> ACCEPTED)
 * - GET    /api/friends              (View active & pending friend connections)
 * - GET    /api/friends/suggestions  (Recommend friends & groups based on shared interests/city)
 * - DELETE /api/friends/:id          (Remove friend connection -> REMOVED or deleted)
 */

// GET /api/friends (View active and pending friend connections)
router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const connections = await query(
      `SELECT fc.*,
              req_u.username AS requester_username, req_u.full_name AS requester_name, req_u.city AS requester_city,
              add_u.username AS addressee_username, add_u.full_name AS addressee_name, add_u.city AS addressee_city
       FROM FRIEND_CONNECTION fc
       JOIN USER_PROFILE req_u ON req_u.user_id = fc.requester_id
       JOIN USER_PROFILE add_u ON add_u.user_id = fc.addressee_id
       WHERE (fc.requester_id = ? OR fc.addressee_id = ?)
         AND fc.status != 'REMOVED'
       ORDER BY fc.updated_at DESC`,
      [userId, userId]
    );

    const activeFriends = connections.filter((c) => c.status === 'ACCEPTED');
    const pendingInvites = connections.filter((c) => c.status === 'PENDING');

    res.json({
      success: true,
      active_count: activeFriends.length,
      pending_count: pendingInvites.length,
      active_friends: activeFriends,
      pending_invites: pendingInvites,
      all_connections: connections
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/friends/suggestions (Sir's Handwritten Requirement: User -> Interests -> Friends Suggest & Group Suggest)
router.get('/suggestions', authenticateJWT, async (req, res, next) => {
  try {
    const myInterests = parseInterests(req.user.interests).map((s) => s.toLowerCase());
    const myCity = (req.user.city || '').toLowerCase();

    const allUsers = await query(
      `SELECT user_id, username, full_name, bio, city, interests
       FROM USER_PROFILE
       WHERE user_id != ?`,
      [req.user.user_id]
    );

    const existingLinks = await query(
      `SELECT requester_id, addressee_id, status
       FROM FRIEND_CONNECTION
       WHERE (requester_id = ? OR addressee_id = ?) AND status IN ('PENDING', 'ACCEPTED')`,
      [req.user.user_id, req.user.user_id]
    );
    const connectedIds = new Set();
    for (const link of existingLinks) {
      connectedIds.add(link.requester_id);
      connectedIds.add(link.addressee_id);
    }

    const suggestions = allUsers
      .filter((u) => !connectedIds.has(u.user_id))
      .map((u) => {
        const theirInterests = parseInterests(u.interests);
        const sharedInterests = theirInterests.filter((tag) =>
          myInterests.includes(String(tag).toLowerCase())
        );
        const sameCity = (u.city || '').toLowerCase() === myCity;
        const matchScore = sharedInterests.length * 25 + (sameCity ? 20 : 0);
        return {
          user_id: u.user_id,
          username: u.username,
          full_name: u.full_name,
          city: u.city,
          interests: theirInterests,
          shared_interests: sharedInterests,
          same_city: sameCity,
          match_score: matchScore,
          reason:
            sharedInterests.length > 0
              ? `Shares ${sharedInterests.length} interest keyword(s): ${sharedInterests.join(', ')}`
              : sameCity
              ? `Located in your city (${u.city})`
              : 'Active VibeLeague member'
        };
      })
      .sort((a, b) => b.match_score - a.match_score);

    res.json({
      success: true,
      user_interests: myInterests,
      suggested_friends: suggestions
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/friends/invite
router.post('/invite', authenticateJWT, async (req, res, next) => {
  try {
    const { addressee_id, username } = req.body;
    let targetUserId = addressee_id;

    if (!targetUserId && username) {
      const found = await queryOne('SELECT user_id FROM USER_PROFILE WHERE username = ?', [
        username.trim()
      ]);
      if (found) targetUserId = found.user_id;
    }

    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        error: 'addressee_id or valid username is required to send a friend invite.'
      });
    }

    if (targetUserId === req.user.user_id) {
      return res.status(400).json({
        success: false,
        error: 'Cannot send a friend invite to yourself.'
      });
    }

    const targetUser = await queryOne(
      'SELECT user_id, username, full_name FROM USER_PROFILE WHERE user_id = ?',
      [targetUserId]
    );
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'Target user not found.' });
    }

    const existing = await queryOne(
      `SELECT * FROM FRIEND_CONNECTION
       WHERE (requester_id = ? AND addressee_id = ?)
          OR (requester_id = ? AND addressee_id = ?)`,
      [req.user.user_id, targetUserId, targetUserId, req.user.user_id]
    );

    if (existing && existing.status !== 'REMOVED') {
      return res.status(409).json({
        success: false,
        error: `Friend connection already exists with status: ${existing.status}`,
        friendship: existing
      });
    }

    if (existing && existing.status === 'REMOVED') {
      await execute(
        `UPDATE FRIEND_CONNECTION
         SET requester_id = ?, addressee_id = ?, status = 'PENDING', updated_at = CURRENT_TIMESTAMP
         WHERE friendship_id = ?`,
        [req.user.user_id, targetUserId, existing.friendship_id]
      );
      const updated = await queryOne('SELECT * FROM FRIEND_CONNECTION WHERE friendship_id = ?', [
        existing.friendship_id
      ]);
      return res.status(201).json({
        success: true,
        message: 'Friend invitation re-sent (PENDING).',
        friendship: updated
      });
    }

    const friendshipId = generateId();
    await execute(
      `INSERT INTO FRIEND_CONNECTION (friendship_id, requester_id, addressee_id, status)
       VALUES (?, ?, ?, 'PENDING')`,
      [friendshipId, req.user.user_id, targetUserId]
    );

    const created = await queryOne('SELECT * FROM FRIEND_CONNECTION WHERE friendship_id = ?', [
      friendshipId
    ]);
    res.status(201).json({
      success: true,
      message: `Friend invitation sent to ${targetUser.full_name}.`,
      friendship: created
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/friends/:id/accept
router.put('/:id/accept', authenticateJWT, async (req, res, next) => {
  try {
    const friendshipId = req.params.id;
    const friendship = await queryOne('SELECT * FROM FRIEND_CONNECTION WHERE friendship_id = ?', [
      friendshipId
    ]);

    if (!friendship) {
      return res.status(404).json({ success: false, error: 'Friend invitation not found.' });
    }

    if (friendship.addressee_id !== req.user.user_id && friendship.requester_id !== req.user.user_id) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You are not part of this friend invitation.'
      });
    }

    await execute(
      `UPDATE FRIEND_CONNECTION SET status = 'ACCEPTED', updated_at = CURRENT_TIMESTAMP WHERE friendship_id = ?`,
      [friendshipId]
    );

    const updated = await queryOne('SELECT * FROM FRIEND_CONNECTION WHERE friendship_id = ?', [
      friendshipId
    ]);
    res.json({
      success: true,
      message: 'Friend connection accepted.',
      friendship: updated
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/friends/:id
router.delete('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const friendshipId = req.params.id;
    const friendship = await queryOne('SELECT * FROM FRIEND_CONNECTION WHERE friendship_id = ?', [
      friendshipId
    ]);
    if (!friendship) {
      return res.status(404).json({ success: false, error: 'Friend connection not found.' });
    }
    if (
      friendship.requester_id !== req.user.user_id &&
      friendship.addressee_id !== req.user.user_id &&
      req.user.role !== 'ADMIN'
    ) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Cannot remove another user’s friend connection.'
      });
    }

    await execute(
      `UPDATE FRIEND_CONNECTION SET status = 'REMOVED', updated_at = CURRENT_TIMESTAMP WHERE friendship_id = ?`,
      [friendshipId]
    );
    res.json({
      success: true,
      message: 'Friend connection removed (status set to REMOVED).'
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
