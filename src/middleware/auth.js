const { verifyToken } = require('../utils/security');
const { queryOne } = require('../config/database');

/**
 * JWT Authentication Middleware (NFR-02, NFR-06)
 * Validates Bearer token and attaches req.user
 */
async function authenticateJWT(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Please provide a Bearer JWT token.'
      });
    }
    const token = authHeader.slice(7).trim();
    const decoded = verifyToken(token);
    const user = await queryOne(
      'SELECT user_id, email, username, full_name, bio, city, interests, preferences, privacy_level, role FROM USER_PROFILE WHERE user_id = ?',
      [decoded.user_id]
    );
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid token: user profile no longer exists.'
      });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: `Invalid or expired JWT token: ${err.message}`
    });
  }
}

/**
 * Administrator Role Guard (FR-14: Platform Moderation)
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Administrator privileges required for platform moderation.'
    });
  }
  next();
}

/**
 * League Membership Privacy Guard (FR-04, NFR-02)
 * Ensures only ACTIVE members of a private league can view feeds, challenges, or entries.
 * Returns HTTP 403 to non-members as required by NFR-02.
 */
async function requireLeagueMember(req, res, next) {
  try {
    const leagueId = req.params.leagueId || req.params.id || req.body.league_id;
    if (!leagueId) {
      return res.status(400).json({ success: false, error: 'League ID is required.' });
    }
    const membership = await queryOne(
      'SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ? AND status = ?',
      [leagueId, req.user.user_id, 'ACTIVE']
    );
    if (!membership && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden (NFR-02 Privacy Guard): Only active league members can access private league content.'
      });
    }
    req.membership = membership;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * League Organizer Guard (FR-03, FR-08, UC-01, UC-03)
 */
async function requireLeagueOrganizer(req, res, next) {
  try {
    const leagueId = req.params.leagueId || req.params.id || req.body.league_id;
    const membership = await queryOne(
      'SELECT * FROM MEMBERSHIP WHERE league_id = ? AND user_id = ? AND status = ? AND role = ?',
      [leagueId, req.user.user_id, 'ACTIVE', 'ORGANIZER']
    );
    if (!membership && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Only the League Organizer can perform this configuration action.'
      });
    }
    req.membership = membership;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  authenticateJWT,
  requireAdmin,
  requireLeagueMember,
  requireLeagueOrganizer
};
