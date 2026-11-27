const { query, queryOne, execute } = require('./config/database');
const { hashPassword } = require('./utils/security');

/**
 * Populates the database with realistic sample data matching Deliverable 1 & 2 wireframes:
 * - Muhammad Asad Hayat Awan (241792) - Team Leader / League Organizer
 * - Affan Tarar (241894) - Team Member / League Peer
 * - Haris Khan - Peer Member (for friend suggestions & 3rd place voting scenarios)
 * - Private League: "BSCS 5B VibeLeague Prime"
 * - Digital Closet Items (Blue Oxford Shirt, Black Chino Trousers, White Minimal Sneakers, Olive Bomber Jacket)
 * - Composed Outfits linked via 3NF OUTFIT_ITEM table
 * - Active Weekly Challenges ("Four workout sessions" FITNESS & "Style one item three ways" OUTFIT)
 * - Submitted Entries verified by Pre-trained AI Fake/Real Classifier
 * - Peer Ratings & Supportive Comments
 * - Historical Weekly Standing Archive (1st Asad: 84 pts, 2nd Affan: 76 pts - matching Figure 1 & Figure 3 wireframes!)
 */

const IDS = {
  ASAD: '11111111-1111-4111-8111-111111111111',
  AFFAN: '22222222-2222-4222-8222-222222222222',
  HARIS: '33333333-3333-4333-8333-333333333333',
  ADMIN: '99999999-9999-4999-8999-999999999999',
  FRIENDSHIP_ASAD_AFFAN: 'f1111111-1111-4111-8111-111111111111',
  LEAGUE_PRIME: 'l1111111-1111-4111-8111-111111111111',
  MEM_ASAD: 'm1111111-1111-4111-8111-111111111111',
  MEM_AFFAN: 'm2222222-2222-4222-8222-222222222222',
  ITEM_BLUE_SHIRT: 'c1111111-1111-4111-8111-111111111111',
  ITEM_BLACK_TROUSERS: 'c2222222-2222-4222-8222-222222222222',
  ITEM_WHITE_SNEAKERS: 'c3333333-3333-4333-8333-333333333333',
  ITEM_AFFAN_JACKET: 'c4444444-4444-4444-8444-444444444444',
  OUTFIT_ASAD_CASUAL: 'o1111111-1111-4111-8111-111111111111',
  OUTFIT_AFFAN_STREET: 'o2222222-2222-4222-8222-222222222222',
  CHAL_FITNESS: 'ch111111-1111-4111-8111-111111111111',
  CHAL_OUTFIT: 'ch222222-2222-4222-8222-222222222222',
  ENTRY_ASAD_FIT: 'e1111111-1111-4111-8111-111111111111',
  ENTRY_ASAD_OUT: 'e2222222-2222-4222-8222-222222222222',
  ENTRY_AFFAN_OUT: 'e3333333-3333-4333-8333-333333333333',
  RATING_ASAD_ON_AFFAN: 'r1111111-1111-4111-8111-111111111111',
  RATING_AFFAN_ON_ASAD: 'r2222222-2222-4222-8222-222222222222',
  COMMENT_ASAD: 'cm111111-1111-4111-8111-111111111111',
  ARCHIVE_W1_ASAD: 'ar111111-1111-4111-8111-111111111111',
  ARCHIVE_W1_AFFAN: 'ar222222-2222-4222-8222-222222222222'
};

async function seedIfEmpty() {
  const existing = await queryOne('SELECT user_id FROM USER_PROFILE WHERE user_id = ?', [IDS.ASAD]);
  if (existing) {
    return { seeded: false, message: 'Database already contains VibeLeague seed data.' };
  }

  const defaultPass = hashPassword('VibeLeague@2026');

  // 1. Seed Profiles (CRUD #1)
  await execute(
    `INSERT INTO USER_PROFILE (user_id, email, username, password_hash, full_name, bio, city, interests, preferences, privacy_level, role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      IDS.ASAD,
      'asad.241792@students.au.edu.pk',
      'asadhayat',
      defaultPass,
      'Muhammad Asad Hayat Awan',
      'Team Leader (241792) | BSCS 5B | Strength training & smart-casual layering.',
      'Islamabad',
      JSON.stringify(['fitness', 'streetwear', 'layering', 'running', 'minimalism']),
      JSON.stringify({ units: 'metric', notifications: true }),
      'FRIENDS_ONLY',
      'ADMIN'
    ]
  );

  await execute(
    `INSERT INTO USER_PROFILE (user_id, email, username, password_hash, full_name, bio, city, interests, preferences, privacy_level, role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      IDS.AFFAN,
      'affan.241894@students.au.edu.pk',
      'affantarar',
      defaultPass,
      'Affan Tarar',
      'Team Member (241894) | BSCS 5B | HIIT workouts & urban monochrome styling.',
      'Islamabad',
      JSON.stringify(['fitness', 'streetwear', 'monochrome', 'calisthenics']),
      JSON.stringify({ units: 'metric', notifications: true }),
      'FRIENDS_ONLY',
      'MEMBER'
    ]
  );

  await execute(
    `INSERT INTO USER_PROFILE (user_id, email, username, password_hash, full_name, bio, city, interests, preferences, privacy_level, role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      IDS.HARIS,
      'haris.peer@students.au.edu.pk',
      'hariskhan',
      defaultPass,
      'Haris Khan',
      'BSCS 5B Fitness & Trail Runner.',
      'Islamabad',
      JSON.stringify(['fitness', 'running', 'layering']),
      JSON.stringify({ units: 'metric' }),
      'PUBLIC',
      'MEMBER'
    ]
  );

  // 2. Seed Friend Connection (CRUD #2)
  await execute(
    `INSERT INTO FRIEND_CONNECTION (friendship_id, requester_id, addressee_id, status)
     VALUES (?, ?, ?, 'ACCEPTED')`,
    [IDS.FRIENDSHIP_ASAD_AFFAN, IDS.ASAD, IDS.AFFAN]
  );

  // 3. Seed Private League (CRUD #3)
  await execute(
    `INSERT INTO LEAGUE (league_id, organizer_id, name, description, is_private, reset_day, status, current_week_no)
     VALUES (?, ?, ?, ?, 1, 'SUN_2359', 'ACTIVE', 2)`,
    [
      IDS.LEAGUE_PRIME,
      IDS.ASAD,
      'BSCS 5B VibeLeague Prime',
      'Private weekly fitness & outfit styling challenge league for BSCS 5B.'
    ]
  );

  // 4. Seed Memberships (CRUD #4)
  await execute(
    `INSERT INTO MEMBERSHIP (membership_id, league_id, user_id, role, status)
     VALUES (?, ?, ?, 'ORGANIZER', 'ACTIVE')`,
    [IDS.MEM_ASAD, IDS.LEAGUE_PRIME, IDS.ASAD]
  );
  await execute(
    `INSERT INTO MEMBERSHIP (membership_id, league_id, user_id, role, status)
     VALUES (?, ?, ?, 'MEMBER', 'ACTIVE')`,
    [IDS.MEM_AFFAN, IDS.LEAGUE_PRIME, IDS.AFFAN]
  );

  // 5. Seed Digital Closet Items matching Deliverable 1 Figure 2 wireframe (CRUD #5)
  await execute(
    `INSERT INTO CLOTHING_ITEM (item_id, user_id, name, category, color, weather_tag, image_url)
     VALUES (?, ?, ?, 'TOP', 'Blue', 'COOL', '/uploads/closet/blue-shirt.jpg')`,
    [IDS.ITEM_BLUE_SHIRT, IDS.ASAD, 'Blue Oxford Shirt']
  );
  await execute(
    `INSERT INTO CLOTHING_ITEM (item_id, user_id, name, category, color, weather_tag, image_url)
     VALUES (?, ?, ?, 'BOTTOM', 'Black', 'ALL_WEATHER', '/uploads/closet/black-trousers.jpg')`,
    [IDS.ITEM_BLACK_TROUSERS, IDS.ASAD, 'Black Chino Trousers']
  );
  await execute(
    `INSERT INTO CLOTHING_ITEM (item_id, user_id, name, category, color, weather_tag, image_url)
     VALUES (?, ?, ?, 'SHOES', 'White', 'ALL_WEATHER', '/uploads/closet/white-sneakers.jpg')`,
    [IDS.ITEM_WHITE_SNEAKERS, IDS.ASAD, 'White Minimalist Sneakers']
  );
  await execute(
    `INSERT INTO CLOTHING_ITEM (item_id, user_id, name, category, color, weather_tag, image_url)
     VALUES (?, ?, ?, 'OUTERWEAR', 'Olive', 'COOL', '/uploads/closet/olive-bomber.jpg')`,
    [IDS.ITEM_AFFAN_JACKET, IDS.AFFAN, 'Olive Street Bomber Jacket']
  );

  // 6. Seed Composed Outfits & 3NF OUTFIT_ITEM Join Table (CRUD #6)
  await execute(
    `INSERT INTO OUTFIT (outfit_id, user_id, title, caption, ai_feedback)
     VALUES (?, ?, ?, ?, ?)`,
    [
      IDS.OUTFIT_ASAD_CASUAL,
      IDS.ASAD,
      'Weekend Casual Look',
      'Blue shirt, black trousers, and white sneakers for breezy Islamabad weather.',
      '[AI Style Assistant] Balanced 3-piece silhouette (Blue + Black + White) ideally suited for COOL 21°C Islamabad weather.'
    ]
  );
  await execute(`INSERT INTO OUTFIT_ITEM (outfit_id, item_id) VALUES (?, ?)`, [
    IDS.OUTFIT_ASAD_CASUAL,
    IDS.ITEM_BLUE_SHIRT
  ]);
  await execute(`INSERT INTO OUTFIT_ITEM (outfit_id, item_id) VALUES (?, ?)`, [
    IDS.OUTFIT_ASAD_CASUAL,
    IDS.ITEM_BLACK_TROUSERS
  ]);
  await execute(`INSERT INTO OUTFIT_ITEM (outfit_id, item_id) VALUES (?, ?)`, [
    IDS.OUTFIT_ASAD_CASUAL,
    IDS.ITEM_WHITE_SNEAKERS
  ]);

  await execute(
    `INSERT INTO OUTFIT (outfit_id, user_id, title, caption, ai_feedback)
     VALUES (?, ?, ?, ?, ?)`,
    [
      IDS.OUTFIT_AFFAN_STREET,
      IDS.AFFAN,
      'Evening Layering Fit',
      'Olive bomber layered for evening walk.',
      '[AI Style Assistant] Clean outerwear layering for cool evening temperatures.'
    ]
  );
  await execute(`INSERT INTO OUTFIT_ITEM (outfit_id, item_id) VALUES (?, ?)`, [
    IDS.OUTFIT_AFFAN_STREET,
    IDS.ITEM_AFFAN_JACKET
  ]);

  // 7. Seed Active Weekly Challenges matching Deliverable 1 Figure 1 wireframe (CRUD #7)
  const nextSunday = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString();
  await execute(
    `INSERT INTO CHALLENGE (challenge_id, league_id, title, type, completion_rules, base_points, week_no, status, deadline)
     VALUES (?, ?, ?, 'FITNESS', ?, 10, 2, 'ACTIVE', ?)`,
    [
      IDS.CHAL_FITNESS,
      IDS.LEAGUE_PRIME,
      'Four workout sessions',
      'Complete 4 structured workout sessions (strength or cardio >= 30 mins) and log activity proof before Sunday 23:59.',
      nextSunday
    ]
  );

  await execute(
    `INSERT INTO CHALLENGE (challenge_id, league_id, title, type, completion_rules, base_points, week_no, status, deadline)
     VALUES (?, ?, ?, 'OUTFIT', ?, 10, 2, 'ACTIVE', ?)`,
    [
      IDS.CHAL_OUTFIT,
      IDS.LEAGUE_PRIME,
      'Style one item three ways',
      'Select saved digital closet items, upload outfit photo with caption before Sunday 23:59. 10 base pts + 5/3/1 peer vote placement bonuses.',
      nextSunday
    ]
  );

  // 8. Seed Challenge Entries with Pre-trained AI Fake/Real Classification (CRUD #8)
  await execute(
    `INSERT INTO CHALLENGE_ENTRY
      (entry_id, challenge_id, user_id, outfit_id, proof_url, activity_log, caption, status, pts, is_reported, ai_authenticity_label, ai_authenticity_score, ai_model_used)
     VALUES (?, ?, ?, NULL, '/uploads/entries/asad-workout.jpg', '4x45min Upper/Lower Split + 5km Run completed', 'Asad completed a workout', 'ACCEPTED', 10, 0, 'REAL', 0.97, 'pretrained-vit-authentic-proof-v2')`,
    [IDS.ENTRY_ASAD_FIT, IDS.CHAL_FITNESS, IDS.ASAD]
  );

  await execute(
    `INSERT INTO CHALLENGE_ENTRY
      (entry_id, challenge_id, user_id, outfit_id, proof_url, activity_log, caption, status, pts, is_reported, ai_authenticity_label, ai_authenticity_score, ai_model_used)
     VALUES (?, ?, ?, ?, '/uploads/entries/asad-outfit.jpg', '', 'Weekend casual look', 'ACCEPTED', 10, 0, 'REAL', 0.98, 'pretrained-vit-authentic-proof-v2')`,
    [IDS.ENTRY_ASAD_OUT, IDS.CHAL_OUTFIT, IDS.ASAD, IDS.OUTFIT_ASAD_CASUAL]
  );

  await execute(
    `INSERT INTO CHALLENGE_ENTRY
      (entry_id, challenge_id, user_id, outfit_id, proof_url, activity_log, caption, status, pts, is_reported, ai_authenticity_label, ai_authenticity_score, ai_model_used)
     VALUES (?, ?, ?, ?, '/uploads/entries/affan-outfit.jpg', '', 'Affan posted a new outfit', 'ACCEPTED', 10, 0, 'REAL', 0.95, 'pretrained-vit-authentic-proof-v2')`,
    [IDS.ENTRY_AFFAN_OUT, IDS.CHAL_OUTFIT, IDS.AFFAN, IDS.OUTFIT_AFFAN_STREET]
  );

  // 9. Seed Peer Ratings (CRUD #9 - 1 vote per friend, no self-voting)
  await execute(
    `INSERT INTO RATING (rating_id, entry_id, voter_id, score_value)
     VALUES (?, ?, ?, 1)`,
    [IDS.RATING_ASAD_ON_AFFAN, IDS.ENTRY_AFFAN_OUT, IDS.ASAD]
  );
  await execute(
    `INSERT INTO RATING (rating_id, entry_id, voter_id, score_value)
     VALUES (?, ?, ?, 1)`,
    [IDS.RATING_AFFAN_ON_ASAD, IDS.ENTRY_ASAD_OUT, IDS.AFFAN]
  );

  // 10. Seed Supportive Comment (CRUD #10)
  await execute(
    `INSERT INTO COMMENT (comment_id, entry_id, author_id, content, is_reported)
     VALUES (?, ?, ?, ?, 0)`,
    [
      IDS.COMMENT_ASAD,
      IDS.ENTRY_AFFAN_OUT,
      IDS.ASAD,
      'Clean olive bomber layering Affan! Great match for Islamabad evening weather.'
    ]
  );

  // 11. Seed Week 1 Historical Standing Archive (1st Asad: 84 pts, 2nd Affan: 76 pts - Deliverable 1 Figure 1 & 3)
  await execute(
    `INSERT INTO WEEKLY_STANDING_ARCHIVE
      (standing_id, league_id, user_id, week_no, completed_cnt, base_points, bonus_points, total_points, final_rank)
     VALUES (?, ?, ?, 1, 7, 70, 14, 84, 1)`,
    [IDS.ARCHIVE_W1_ASAD, IDS.LEAGUE_PRIME, IDS.ASAD]
  );
  await execute(
    `INSERT INTO WEEKLY_STANDING_ARCHIVE
      (standing_id, league_id, user_id, week_no, completed_cnt, base_points, bonus_points, total_points, final_rank)
     VALUES (?, ?, ?, 1, 7, 70, 6, 76, 2)`,
    [IDS.ARCHIVE_W1_AFFAN, IDS.LEAGUE_PRIME, IDS.AFFAN]
  );

  return {
    seeded: true,
    message: 'Seeded all 10 CRUD entities + 3NF relationships for Asad (241792) & Affan (241894).'
  };
}

module.exports = {
  IDS,
  seedIfEmpty
};
