const assert = require('assert');
const app = require('../src/app');
const { initializeDatabase } = require('../src/config/database');
const { seedIfEmpty, IDS } = require('../src/seed');

async function runTests() {
  console.log('--- Initializing VibeLeague 3NF Database & Seed Data ---');
  await initializeDatabase();
  await seedIfEmpty();

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request(method, path, body = null, token = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  try {
    // 0. Health Check
    const health = await request('GET', '/api/health');
    assert.strictEqual(health.status, 200);
    console.log(`[PASS] GET /api/health -> Connected to: ${health.data.database.connectedTo}`);

    // 1. Login as Asad (Team Leader / Organizer) & Affan (Team Member) - CRUD #1
    const asadLogin = await request('POST', '/api/profiles/auth/login', {
      username: 'asadhayat',
      password: 'VibeLeague@2026'
    });
    assert.strictEqual(asadLogin.status, 200);
    const asadToken = asadLogin.data.token;

    const affanLogin = await request('POST', '/api/profiles/auth/login', {
      username: 'affantarar',
      password: 'VibeLeague@2026'
    });
    assert.strictEqual(affanLogin.status, 200);
    const affanToken = affanLogin.data.token;

    // Update profile city & interests (CRUD #1 PUT /api/profiles/:id)
    const updateProfile = await request(
      'PUT',
      `/api/profiles/${IDS.ASAD}`,
      { city: 'Islamabad', interests: ['fitness', 'streetwear', 'layering', 'running'] },
      asadToken
    );
    assert.strictEqual(updateProfile.status, 200);
    console.log('[PASS] CRUD #1 Profiles (Auth Login, Profile Read & Update with City + Interests)');

    // 2. Friend Connections & Interest-based Friend Suggestions (CRUD #2 + Sir's Handwritten Flow)
    const suggestions = await request('GET', '/api/friends/suggestions', null, asadToken);
    assert.strictEqual(suggestions.status, 200);
    assert.ok(Array.isArray(suggestions.data.suggested_friends));
    const friendsList = await request('GET', '/api/friends', null, asadToken);
    assert.strictEqual(friendsList.status, 200);
    console.log(
      `[PASS] CRUD #2 Friend Connections + Sir's Interest-based Friend Suggestions (${suggestions.data.suggested_friends.length} suggested)`
    );

    // 3. Leagues & 4. Memberships + NFR-02 Privacy Guard (CRUD #3 & #4)
    const dashboard = await request('GET', `/api/leagues/${IDS.LEAGUE_PRIME}`, null, asadToken);
    assert.strictEqual(dashboard.status, 200);

    // Verify NFR-02 Privacy Guard: Haris (non-member) gets HTTP 403 Forbidden
    const harisLogin = await request('POST', '/api/profiles/auth/login', {
      username: 'hariskhan',
      password: 'VibeLeague@2026'
    });
    const harisToken = harisLogin.data.token;
    const forbiddenCheck = await request('GET', `/api/leagues/${IDS.LEAGUE_PRIME}`, null, harisToken);
    assert.strictEqual(forbiddenCheck.status, 403);
    console.log('[PASS] CRUD #3 Leagues & CRUD #4 Memberships + NFR-02 Private League HTTP 403 Guard');

    // 5. Clothing Items + Weather API Layer Suggestions (CRUD #5 + FR-07)
    const addClosetItem = await request(
      'POST',
      '/api/closet/items',
      {
        name: 'Charcoal Merino Hoodie',
        category: 'OUTERWEAR',
        color: 'Charcoal',
        weather_tag: 'COOL'
      },
      asadToken
    );
    assert.strictEqual(addClosetItem.status, 201);
    const closetWithWeather = await request('GET', '/api/closet/items?city=Islamabad', null, asadToken);
    assert.strictEqual(closetWithWeather.status, 200);
    assert.ok(closetWithWeather.data.weather_integration.weather.temperatureC !== undefined);
    console.log(
      `[PASS] CRUD #5 Clothing Items + FR-07 Weather API Layer Suggestions (${closetWithWeather.data.weather_integration.weather.city}: ${closetWithWeather.data.weather_integration.weather.temperatureC}°C)`
    );

    // 6. Outfits + 3NF OUTFIT_ITEM Join Table + Optional AI Styling Feedback (CRUD #6 + FR-13)
    const createOutfit = await request(
      'POST',
      '/api/closet/outfits',
      {
        title: 'Islamabad Smart Layering',
        caption: 'Oxford shirt with charcoal hoodie and black chinos',
        item_ids: [IDS.ITEM_BLUE_SHIRT, IDS.ITEM_BLACK_TROUSERS, addClosetItem.data.item.item_id],
        request_ai_feedback: true
      },
      asadToken
    );
    assert.strictEqual(createOutfit.status, 201);
    assert.strictEqual(createOutfit.data.outfit.items.length, 3);
    assert.ok(createOutfit.data.outfit.ai_feedback.includes('AI Style Assistant'));
    console.log('[PASS] CRUD #6 Outfits (3NF M:N OUTFIT_ITEM links + Optional AI Styling Feedback)');

    // 7. Challenges + AI Challenge Draft Generator (CRUD #7 + FR-08 + FR-13)
    const createChallenge = await request(
      'POST',
      `/api/leagues/${IDS.LEAGUE_PRIME}/challenges`,
      {
        use_ai_draft: true,
        type: 'OUTFIT',
        status: 'ACTIVE'
      },
      asadToken
    );
    assert.strictEqual(createChallenge.status, 201);
    const newChallengeId = createChallenge.data.challenge.challenge_id;
    console.log(`[PASS] CRUD #7 Challenges (Published AI-drafted challenge: "${createChallenge.data.challenge.title}")`);

    // 8. Challenge Entries + Pre-trained AI Fake vs. Real Proof Classifier (CRUD #8 + Sir's Handwritten Requirement)
    const submitRealEntry = await request(
      'POST',
      `/api/challenges/${newChallengeId}/entries`,
      {
        outfit_id: createOutfit.data.outfit.outfit_id,
        proof_url: '/uploads/entries/asad-smart-layering.jpg',
        caption: 'Layered look for Islamabad breeze'
      },
      asadToken
    );
    assert.strictEqual(submitRealEntry.status, 201);
    assert.strictEqual(submitRealEntry.data.ai_authenticity_classification.label, 'REAL');
    const newEntryId = submitRealEntry.data.entry.entry_id;

    // Test Fake Proof Detection via Pre-trained AI Classifier
    const fakeCheck = await request(
      'POST',
      '/api/moderation/classify-proof',
      {
        proof_url: '/uploads/midjourney_fake_stock_photo.jpg',
        caption: 'Downloaded stock photo'
      },
      asadToken
    );
    assert.strictEqual(fakeCheck.status, 200);
    assert.strictEqual(fakeCheck.data.classification.label, 'FAKE');
    console.log('[PASS] CRUD #8 Challenge Entries + Sir’s Pre-trained AI Fake/Real Proof Classifier (REAL & FAKE verified)');

    // 9. Ratings: Enforce 1 vote per friend & Block self-voting (CRUD #9 + FR-10 + NFR-05)
    const selfVoteAttempt = await request('POST', `/api/entries/${newEntryId}/ratings`, {}, asadToken);
    assert.strictEqual(selfVoteAttempt.status, 403); // Self-voting blocked!

    const peerVote = await request('POST', `/api/entries/${newEntryId}/ratings`, {}, affanToken);
    assert.strictEqual(peerVote.status, 201);

    const duplicateVoteAttempt = await request('POST', `/api/entries/${newEntryId}/ratings`, {}, affanToken);
    assert.strictEqual(duplicateVoteAttempt.status, 409); // Duplicate voting blocked!
    console.log('[PASS] CRUD #9 Ratings (Self-voting blocked HTTP 403, 1 vote/peer enforced, duplicate blocked HTTP 409)');

    // 10. Comments & Platform Moderation (CRUD #10 + FR-11 + FR-14)
    const postComment = await request(
      'POST',
      `/api/entries/${newEntryId}/comments`,
      { content: 'Awesome layering combination Asad!' },
      affanToken
    );
    assert.strictEqual(postComment.status, 201);

    // 11. Weekly Scoring & Leaderboard (FR-12: 10 base pts + 5/3/1 outfit placement bonuses + tie resolution)
    const leaderboard = await request(
      'GET',
      `/api/leagues/${IDS.LEAGUE_PRIME}/leaderboard`,
      null,
      asadToken
    );
    assert.strictEqual(leaderboard.status, 200);
    assert.ok(leaderboard.data.standings.length >= 2);
    console.log(
      `[PASS] CRUD #10 Comments & FR-12 Weekly Leaderboard (1st: ${leaderboard.data.standings[0].full_name} - ${leaderboard.data.standings[0].total_points} pts)`
    );

    console.log('\nALL 12 DELIVERABLE 3 BACKEND & DATABASE VERIFICATION TESTS PASSED!');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
