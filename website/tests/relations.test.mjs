import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORY_IDS,
  INVERSE_RELATION_MAP,
  SYMMETRIC_RELATIONS,
  validateCategorySpecs,
  buildDefaultSpecs,
} from '../scripts/lib/models/index.mjs';

test('Every category has a valid typed spec schema and inverse relation mappings are self-consistent', () => {
  // Verify every inverse of an inverse returns the original relation_type
  for (const [rel, inv] of Object.entries(INVERSE_RELATION_MAP)) {
    assert.equal(INVERSE_RELATION_MAP[inv], rel, `Inverse mismatch for ${rel} -> ${inv}`);
    if (SYMMETRIC_RELATIONS.has(rel)) {
      assert.equal(inv, rel, `Symmetric relation ${rel} must invert to itself`);
    }
  }

  // Validate typed category-specific specs across all 6 product categories
  for (const cat of CATEGORY_IDS) {
    const sample = {
      slug: cat === 'stream-pets' ? 'clover' : `sample-${cat}`,
      category: cat,
      features: { outfits: ['Lv.1'], animations: ['Bounce'], expressions: ['Smile'], gags: ['Hearts'] },
    };
    const defaults = buildDefaultSpecs(sample);
    const validated = validateCategorySpecs(cat, defaults);
    assert.ok(validated && typeof validated === 'object', `Specs failed for ${cat}`);
    assert.equal(Object.keys(validated).length > 0, true, `Specs empty for ${cat}`);
  }

  // Verify specific domain fields exist per type
  assert.equal(validateCategorySpecs('stream-pets', buildDefaultSpecs({ slug: 'clover', category: 'stream-pets' })).control_count, 109);
  assert.deepEqual(
    validateCategorySpecs('stream-villages', buildDefaultSpecs({ category: 'stream-villages' })).chat_commands,
    ['!join', '!fish', '!build'],
  );
  assert.equal(validateCategorySpecs('avatars-army', buildDefaultSpecs({ category: 'avatars-army' })).target_fps, 60);
  assert.equal(validateCategorySpecs('chat-widgets', buildDefaultSpecs({ category: 'chat-widgets' })).auto_fade, true);
  assert.equal(validateCategorySpecs('overlays', buildDefaultSpecs({ category: 'overlays' })).resolution, '1920x1080');
  assert.equal(validateCategorySpecs('bundles', buildDefaultSpecs({ category: 'bundles' })).pack_count, 3);
});
