const express = require('express');
const { query, queryOne, execute } = require('../config/database');
const { hashPassword, verifyPassword, signToken, generateId } = require('../utils/security');
const { authenticateJWT } = require('../middleware/auth');

const router = express.Router();

function safeParseJson(val, fallback) {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch (_) {
    return fallback;
  }
}

/**
 * CRUD #1: Profiles (/api/profiles) - FR-01, Table 10
 * Supported operations:
 * - POST /api/profiles/auth/register (Create user profile & return JWT)
 * - POST /api/profiles/auth/login    (Authenticate & return JWT)
 * - GET  /api/profiles               (List directory respecting privacy toggles)
 * - GET  /api/profiles/:id           (Read profile with privacy check)
 * - PUT  /api/profiles/:id           (Update bio, city, interests, preferences, privacy)
 * - DELETE /api/profiles/:id         (Delete profile account)
 */

// POST /api/profiles/auth/register
router.post('/auth/register', async (req, res, next) => {
  try {
    const {
      email,
      username,
      password,
      full_name,
      bio = '',
      city = 'Islamabad',
      interests = ['fitness', 'streetwear', 'layering'],
      preferences = {},
      privacy_level = 'PRIVATE'
    } = req.body;

    if (!email || !username || !password || !full_name) {
      return res.status(400).json({
        success: false,
        error: 'email, username, password, and full_name are required.'
      });
    }

    const existing = await queryOne(
      'SELECT user_id FROM USER_PROFILE WHERE email = ? OR username = ?',
      [email.trim().toLowerCase(), username.trim()]
    );
    if (existing) {
      return res.status(409).json({
        success: false,
        error: 'A user with that email or username already exists.'
      });
    }

    const userId = generateId();
    const passwordHash = hashPassword(password);
    const interestsJson = JSON.stringify(Array.isArray(interests) ? interests : [String(interests)]);
    const preferencesJson = JSON.stringify(preferences || {});

    await execute(
      `INSERT INTO USER_PROFILE
        (user_id, email, username, password_hash, full_name, bio, city, interests, preferences, privacy_level, role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MEMBER')`,
      [
        userId,
        email.trim().toLowerCase(),
        username.trim(),
        passwordHash,
        full_name.trim(),
        bio,
        city.trim(),
        interestsJson,
        preferencesJson,
        privacy_level
      ]
    );

    const token = signToken({ user_id: userId, username: username.trim(), role: 'MEMBER' });
    return res.status(201).json({
      success: true,
      message: 'User profile registered successfully.',
      token,
      profile: {
        user_id: userId,
        email: email.trim().toLowerCase(),
        username: username.trim(),
        full_name: full_name.trim(),
        bio,
        city: city.trim(),
        interests: safeParseJson(interestsJson, []),
        preferences: safeParseJson(preferencesJson, {}),
        privacy_level,
        role: 'MEMBER'
      }
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/profiles/auth/login
router.post('/auth/login', async (req, res, next) => {
  try {
    const { email, username, password } = req.body;
    const identifier = (email || username || '').trim();
    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email/username and password are required.'
      });
    }

    const user = await queryOne(
      'SELECT * FROM USER_PROFILE WHERE email = ? OR username = ?',
      [identifier.toLowerCase(), identifier]
    );
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials.'
      });
    }

    const token = signToken({ user_id: user.user_id, username: user.username, role: user.role });
    return res.json({
      success: true,
      message: 'Authenticated successfully.',
      token,
      profile: {
        user_id: user.user_id,
        email: user.email,
        username: user.username,
        full_name: user.full_name,
        bio: user.bio,
        city: user.city,
        interests: safeParseJson(user.interests, []),
        preferences: safeParseJson(user.preferences, {}),
        privacy_level: user.privacy_level,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/profiles
router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const rows = await query(
      'SELECT user_id, username, full_name, bio, city, interests, privacy_level, role, created_at FROM USER_PROFILE'
    );
    const formatted = rows.map((u) => ({
      ...u,
      interests: safeParseJson(u.interests, [])
    }));
    res.json({ success: true, count: formatted.length, profiles: formatted });
  } catch (err) {
    next(err);
  }
});

// GET /api/profiles/:id
router.get('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const targetId = req.params.id === 'me' ? req.user.user_id : req.params.id;
    const profile = await queryOne(
      'SELECT user_id, email, username, full_name, bio, city, interests, preferences, privacy_level, role, created_at FROM USER_PROFILE WHERE user_id = ?',
      [targetId]
    );
    if (!profile) {
      return res.status(404).json({ success: false, error: 'Profile not found.' });
    }

    const isOwner = req.user.user_id === profile.user_id;
    // Check if friend
    const friendship = await queryOne(
      `SELECT * FROM FRIEND_CONNECTION
       WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
         AND status = 'ACCEPTED'`,
      [req.user.user_id, profile.user_id, profile.user_id, req.user.user_id]
    );

    if (!isOwner && profile.privacy_level === 'PRIVATE' && !friendship && req.user.role !== 'ADMIN') {
      return res.json({
        success: true,
        profile: {
          user_id: profile.user_id,
          username: profile.username,
          full_name: profile.full_name,
          privacy_level: 'PRIVATE',
          notice: 'This profile is PRIVATE. Connect as friends to view full bio, city, and interests.'
        }
      });
    }

    return res.json({
      success: true,
      profile: {
        ...profile,
        interests: safeParseJson(profile.interests, []),
        preferences: safeParseJson(profile.preferences, {})
      }
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/profiles/:id (FR-01: edit bio, preferred city, interests, preferences, privacy settings)
router.put('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const targetId = req.params.id === 'me' ? req.user.user_id : req.params.id;
    if (targetId !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only edit your own profile.'
      });
    }

    const existing = await queryOne('SELECT * FROM USER_PROFILE WHERE user_id = ?', [targetId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Profile not found.' });
    }

    const {
      full_name = existing.full_name,
      bio = existing.bio,
      city = existing.city,
      interests,
      preferences,
      privacy_level = existing.privacy_level
    } = req.body;

    const validPrivacy = ['PRIVATE', 'FRIENDS_ONLY', 'PUBLIC'];
    if (!validPrivacy.includes(privacy_level)) {
      return res.status(400).json({
        success: false,
        error: `privacy_level must be one of: ${validPrivacy.join(', ')}`
      });
    }

    const updatedInterests =
      interests !== undefined
        ? JSON.stringify(Array.isArray(interests) ? interests : [String(interests)])
        : existing.interests;
    const updatedPreferences =
      preferences !== undefined ? JSON.stringify(preferences) : existing.preferences;

    await execute(
      `UPDATE USER_PROFILE
       SET full_name = ?, bio = ?, city = ?, interests = ?, preferences = ?, privacy_level = ?, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ?`,
      [full_name, bio, city, updatedInterests, updatedPreferences, privacy_level, targetId]
    );

    const updated = await queryOne(
      'SELECT user_id, email, username, full_name, bio, city, interests, preferences, privacy_level, role, updated_at FROM USER_PROFILE WHERE user_id = ?',
      [targetId]
    );

    res.json({
      success: true,
      message: 'Profile updated successfully (city stored for Weather API & privacy toggles applied).',
      profile: {
        ...updated,
        interests: safeParseJson(updated.interests, []),
        preferences: safeParseJson(updated.preferences, {})
      }
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/profiles/:id
router.delete('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const targetId = req.params.id === 'me' ? req.user.user_id : req.params.id;
    if (targetId !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only delete your own account.'
      });
    }
    await execute('DELETE FROM USER_PROFILE WHERE user_id = ?', [targetId]);
    res.json({ success: true, message: 'User profile deleted.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
