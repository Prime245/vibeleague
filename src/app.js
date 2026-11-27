const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const { getConnectionInfo, query } = require('./config/database');
const profileRoutes = require('./routes/profileRoutes');
const friendRoutes = require('./routes/friendRoutes');
const leagueRoutes = require('./routes/leagueRoutes');
const closetRoutes = require('./routes/closetRoutes');
const entryRoutes = require('./routes/entryRoutes');
const moderationRoutes = require('./routes/moderationRoutes');

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static uploaded media if present
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Root API Health & Deliverable 3 Architecture Summary Endpoint
app.get(['/', '/api', '/api/health'], async (req, res) => {
  try {
    const dbInfo = await getConnectionInfo();
    const userCount = await query('SELECT COUNT(*) AS cnt FROM USER_PROFILE');
    const leagueCount = await query('SELECT COUNT(*) AS cnt FROM LEAGUE');

    res.json({
      success: true,
      project: 'VibeLeague — Social Fitness & Outfit Challenge Web Application',
      course: 'Full Stack Web Development Lab (CS-301L) | BSCS 5B | Fall 2026 | Deliverable 3',
      team_members: [
        { name: 'Muhammad Asad Hayat Awan', roll_no: '241792', role: 'Team Leader' },
        { name: 'Affan Tarar', roll_no: '241894', role: 'Team Member' }
      ],
      database: {
        ...dbInfo,
        schema_normalization: '3NF (10 Core CRUD Entities + OUTFIT_ITEM Join Table + WEEKLY_STANDING_ARCHIVE)',
        seeded_users: Number(userCount[0]?.cnt || 0),
        seeded_leagues: Number(leagueCount[0]?.cnt || 0)
      },
      implemented_crud_endpoints: {
        '1_Profiles': '/api/profiles (POST /auth/register, POST /auth/login, GET /, GET /:id, PUT /:id, DELETE /:id)',
        '2_Friend_Connections': '/api/friends (POST /invite, PUT /:id/accept, GET /, GET /suggestions [Interests Match], DELETE /:id)',
        '3_Leagues': '/api/leagues (POST /, GET /, GET /:id, PUT /:id, PATCH /:id/close, DELETE /:id)',
        '4_Memberships': '/api/leagues/:id/members (GET /, POST /invite, PUT /join, PATCH /:uid/role, DELETE /leave)',
        '5_Clothing_Items': '/api/closet/items (GET / [+Weather API tips], POST /, PUT /:id, DELETE /:id)',
        '6_Outfits': '/api/closet/outfits (GET /, POST /, PUT /:id, DELETE /:id, POST /:id/ai-tips)',
        '7_Challenges': '/api/leagues/:id/challenges (GET /, POST / [+AI Draft], PUT /:cid, PATCH /:cid/archive, DELETE /:cid)',
        '8_Challenge_Entries': '/api/challenges/:id/entries (GET /, POST / [+Pre-trained AI Fake/Real Classifier], PUT /:eid, DELETE /:eid)',
        '9_Ratings': '/api/entries/:eid/ratings (GET /, POST / [1 vote/peer, no self-vote], PUT /, DELETE /)',
        '10_Comments': '/api/entries/:eid/comments (GET /, POST /, PUT /:cid, DELETE /:cid)',
        '11_Weekly_Leaderboard_&_Archive': '/api/leagues/:id/leaderboard (GET /, POST /archive, GET /history)',
        '12_Platform_Moderation_&_Pretrained_AI': '/api/moderation (GET /queue, POST /classify-proof, POST /entries/:eid/report, DELETE /entries/:eid, DELETE /comments/:cid)'
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mount all 10 Deliverable 1 & 2 CRUD REST API Routes (Table 10)
app.use('/api/profiles', profileRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/leagues', leagueRoutes);
app.use('/api/closet', closetRoutes);
app.use('/api', entryRoutes); // Handles /api/challenges/:id/entries, /api/entries/:eid/ratings, /api/entries/:eid/comments
app.use('/api/moderation', moderationRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route ${req.method} ${req.originalUrl} not found. Visit GET /api/health for full endpoint map.`
  });
});

// Centralized Error Handler
app.use((err, req, res, next) => {
  console.error('[API Error]:', err.message);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error'
  });
});

module.exports = app;
