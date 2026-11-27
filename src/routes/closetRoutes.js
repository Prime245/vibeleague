const express = require('express');
const { query, queryOne, execute } = require('../config/database');
const { generateId } = require('../utils/security');
const { authenticateJWT } = require('../middleware/auth');
const { getCurrentWeather, suggestLayers } = require('../services/WeatherIntegrationService');
const { generateStylingFeedback } = require('../services/AIIntegrationService');

const router = express.Router();

/**
 * CRUD #5: Clothing Items (/api/closet/items) - FR-05, FR-07, UC-02, Table 10
 * CRUD #6: Outfits & M:N OUTFIT_ITEM (/api/closet/outfits) - FR-06, FR-13, Table 10
 */

const VALID_CATEGORIES = ['TOP', 'BOTTOM', 'SHOES', 'OUTERWEAR', 'ACCESSORY'];
const VALID_WEATHER_TAGS = ['WARM', 'COOL', 'COLD', 'RAINY', 'ALL_WEATHER'];

// GET /api/closet/items (Fetch digital closet items + real-time local Weather API layer suggestions)
router.get('/items', authenticateJWT, async (req, res, next) => {
  try {
    const city = req.query.city || req.user.city || 'Islamabad';
    const items = await query(
      `SELECT * FROM CLOTHING_ITEM WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user.user_id]
    );

    const weatherDTO = await getCurrentWeather(city);
    const layerAdvice = suggestLayers(weatherDTO, items);

    res.json({
      success: true,
      count: items.length,
      items,
      weather_integration: layerAdvice
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/closet/weather (Dedicated weather + closet layer recommendation endpoint - FR-07)
router.get('/weather', authenticateJWT, async (req, res, next) => {
  try {
    const city = req.query.city || req.user.city || 'Islamabad';
    const items = await query(
      `SELECT * FROM CLOTHING_ITEM WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user.user_id]
    );
    const weatherDTO = await getCurrentWeather(city);
    const layerAdvice = suggestLayers(weatherDTO, items);
    res.json({
      success: true,
      ...layerAdvice
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/closet/items (Add clothing item with image, category, and weather tag - FR-05)
router.post('/items', authenticateJWT, async (req, res, next) => {
  try {
    const {
      name,
      category,
      color = '',
      weather_tag = 'ALL_WEATHER',
      image_url = ''
    } = req.body;

    if (!name || !category) {
      return res.status(400).json({
        success: false,
        error: 'name and category (TOP, BOTTOM, SHOES, OUTERWEAR, ACCESSORY) are required.'
      });
    }

    const normCategory = String(category).toUpperCase();
    const normWeather = String(weather_tag).toUpperCase();

    if (!VALID_CATEGORIES.includes(normCategory)) {
      return res.status(400).json({
        success: false,
        error: `Invalid category. Must be one of: ${VALID_CATEGORIES.join(', ')}`
      });
    }
    if (!VALID_WEATHER_TAGS.includes(normWeather)) {
      return res.status(400).json({
        success: false,
        error: `Invalid weather_tag. Must be one of: ${VALID_WEATHER_TAGS.join(', ')}`
      });
    }

    const itemId = generateId();
    await execute(
      `INSERT INTO CLOTHING_ITEM (item_id, user_id, name, category, color, weather_tag, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        itemId,
        req.user.user_id,
        name.trim(),
        normCategory,
        color.trim(),
        normWeather,
        image_url || `/uploads/closet/${itemId}.jpg`
      ]
    );

    const created = await queryOne('SELECT * FROM CLOTHING_ITEM WHERE item_id = ?', [itemId]);
    res.status(201).json({
      success: true,
      message: 'Clothing item saved to digital closet.',
      item: created
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/closet/items/:id (Edit clothing item details/tags)
router.put('/items/:id', authenticateJWT, async (req, res, next) => {
  try {
    const itemId = req.params.id;
    const existing = await queryOne('SELECT * FROM CLOTHING_ITEM WHERE item_id = ?', [itemId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Clothing item not found.' });
    }
    if (existing.user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only edit items in your own digital closet.'
      });
    }

    const {
      name = existing.name,
      category = existing.category,
      color = existing.color,
      weather_tag = existing.weather_tag,
      image_url = existing.image_url
    } = req.body;

    const normCategory = String(category).toUpperCase();
    const normWeather = String(weather_tag).toUpperCase();

    await execute(
      `UPDATE CLOTHING_ITEM
       SET name = ?, category = ?, color = ?, weather_tag = ?, image_url = ?
       WHERE item_id = ?`,
      [name, normCategory, color, normWeather, image_url, itemId]
    );

    const updated = await queryOne('SELECT * FROM CLOTHING_ITEM WHERE item_id = ?', [itemId]);
    res.json({
      success: true,
      message: 'Clothing item updated.',
      item: updated
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/closet/items/:id
router.delete('/items/:id', authenticateJWT, async (req, res, next) => {
  try {
    const itemId = req.params.id;
    const existing = await queryOne('SELECT * FROM CLOTHING_ITEM WHERE item_id = ?', [itemId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Clothing item not found.' });
    }
    if (existing.user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Cannot delete another member’s clothing item.'
      });
    }

    await execute('DELETE FROM CLOTHING_ITEM WHERE item_id = ?', [itemId]);
    res.json({
      success: true,
      message: 'Clothing item removed from digital closet.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * ============================================================================
 * CRUD #6: Outfits (/api/closet/outfits) + 3NF M:N OUTFIT_ITEM Join Table
 * - GET    /api/closet/outfits              (List composed outfits with linked clothing items)
 * - POST   /api/closet/outfits              (Compose outfit from saved clothing items)
 * - PUT    /api/closet/outfits/:id          (Edit outfit title, caption, or item combination)
 * - DELETE /api/closet/outfits/:id          (Delete composed outfit)
 * - POST   /api/closet/outfits/:id/ai-tips  (Request optional AI styling feedback - FR-13)
 * ============================================================================
 */

async function hydrateOutfitItems(outfit) {
  const items = await query(
    `SELECT ci.*
     FROM OUTFIT_ITEM oi
     JOIN CLOTHING_ITEM ci ON ci.item_id = oi.item_id
     WHERE oi.outfit_id = ?`,
    [outfit.outfit_id]
  );
  return { ...outfit, items };
}

router.get('/outfits', authenticateJWT, async (req, res, next) => {
  try {
    const outfits = await query(
      `SELECT * FROM OUTFIT WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user.user_id]
    );
    const hydrated = [];
    for (const o of outfits) {
      hydrated.push(await hydrateOutfitItems(o));
    }
    res.json({
      success: true,
      count: hydrated.length,
      outfits: hydrated
    });
  } catch (err) {
    next(err);
  }
});

router.post('/outfits', authenticateJWT, async (req, res, next) => {
  try {
    const { title, caption = '', item_ids = [], request_ai_feedback = true } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Outfit title is required.'
      });
    }

    const outfitId = generateId();
    await execute(
      `INSERT INTO OUTFIT (outfit_id, user_id, title, caption, ai_feedback)
       VALUES (?, ?, ?, ?, '')`,
      [outfitId, req.user.user_id, title.trim(), caption]
    );

    if (Array.isArray(item_ids)) {
      for (const itemId of item_ids) {
        const item = await queryOne(
          'SELECT * FROM CLOTHING_ITEM WHERE item_id = ? AND user_id = ?',
          [itemId, req.user.user_id]
        );
        if (item) {
          await execute(
            `INSERT INTO OUTFIT_ITEM (outfit_id, item_id) VALUES (?, ?)`,
            [outfitId, itemId]
          );
        }
      }
    }

    let created = await queryOne('SELECT * FROM OUTFIT WHERE outfit_id = ?', [outfitId]);
    let hydrated = await hydrateOutfitItems(created);

    if (request_ai_feedback) {
      const weather = await getCurrentWeather(req.user.city || 'Islamabad');
      const feedback = generateStylingFeedback(hydrated.title, hydrated.items, weather);
      await execute(`UPDATE OUTFIT SET ai_feedback = ? WHERE outfit_id = ?`, [
        feedback,
        outfitId
      ]);
      hydrated.ai_feedback = feedback;
    }

    res.status(201).json({
      success: true,
      message: 'Outfit composed from digital closet items (linked via 3NF OUTFIT_ITEM table).',
      outfit: hydrated
    });
  } catch (err) {
    next(err);
  }
});

router.put('/outfits/:id', authenticateJWT, async (req, res, next) => {
  try {
    const outfitId = req.params.id;
    const existing = await queryOne('SELECT * FROM OUTFIT WHERE outfit_id = ?', [outfitId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Outfit not found.' });
    }
    if (existing.user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only edit your own outfits.'
      });
    }

    const { title = existing.title, caption = existing.caption, item_ids } = req.body;
    await execute(
      `UPDATE OUTFIT SET title = ?, caption = ?, updated_at = CURRENT_TIMESTAMP WHERE outfit_id = ?`,
      [title, caption, outfitId]
    );

    if (Array.isArray(item_ids)) {
      await execute('DELETE FROM OUTFIT_ITEM WHERE outfit_id = ?', [outfitId]);
      for (const itemId of item_ids) {
        const item = await queryOne(
          'SELECT * FROM CLOTHING_ITEM WHERE item_id = ? AND user_id = ?',
          [itemId, req.user.user_id]
        );
        if (item) {
          await execute(`INSERT INTO OUTFIT_ITEM (outfit_id, item_id) VALUES (?, ?)`, [
            outfitId,
            itemId
          ]);
        }
      }
    }

    const updated = await queryOne('SELECT * FROM OUTFIT WHERE outfit_id = ?', [outfitId]);
    const hydrated = await hydrateOutfitItems(updated);

    res.json({
      success: true,
      message: 'Outfit combination updated.',
      outfit: hydrated
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/outfits/:id', authenticateJWT, async (req, res, next) => {
  try {
    const outfitId = req.params.id;
    const existing = await queryOne('SELECT * FROM OUTFIT WHERE outfit_id = ?', [outfitId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Outfit not found.' });
    }
    if (existing.user_id !== req.user.user_id && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Cannot delete another member’s outfit.'
      });
    }

    await execute('DELETE FROM OUTFIT WHERE outfit_id = ?', [outfitId]);
    res.json({
      success: true,
      message: 'Outfit deleted.'
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/closet/outfits/:id/ai-tips (FR-13: Optional AI Styling Feedback)
router.post('/outfits/:id/ai-tips', authenticateJWT, async (req, res, next) => {
  try {
    const outfitId = req.params.id;
    const existing = await queryOne('SELECT * FROM OUTFIT WHERE outfit_id = ?', [outfitId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Outfit not found.' });
    }
    const hydrated = await hydrateOutfitItems(existing);
    const weather = await getCurrentWeather(req.user.city || 'Islamabad');
    const feedback = generateStylingFeedback(hydrated.title, hydrated.items, weather);

    await execute(
      `UPDATE OUTFIT SET ai_feedback = ?, updated_at = CURRENT_TIMESTAMP WHERE outfit_id = ?`,
      [feedback, outfitId]
    );
    hydrated.ai_feedback = feedback;

    res.json({
      success: true,
      message: 'Optional AI styling tips generated (non-scoring advice).',
      ai_feedback: feedback,
      outfit: hydrated
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
