import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatShortDate, isValidSafeUrl, parseTags, sanitizeId, sanitizeSlug } from './validation';

describe('validation & sanitization helpers', () => {
  it('blocks unsafe URL schemes and accepts relative bundled asset paths', () => {
    assert.equal(isValidSafeUrl('javascript:alert(1)'), false);
    assert.equal(isValidSafeUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isValidSafeUrl('vbscript:msgbox(1)'), false);
    assert.equal(isValidSafeUrl('./assets/blog/welcome_v2.jpg'), true);
    assert.equal(isValidSafeUrl('/assets/vehicles/400.webp'), true);
    assert.equal(isValidSafeUrl('https://discord.gg/example'), true);
    assert.equal(isValidSafeUrl(''), true);
  });

  it('sanitizes IDs and slugs cleanly', () => {
    assert.equal(sanitizeId('  My Test_Item!! 123  '), 'my-test_item-123');
    assert.equal(sanitizeSlug('Hello World // Guide #1'), 'hello-world-guide-1');
  });

  it('parses bilingual comma-separated tags with max limit', () => {
    assert.deepEqual(parseTags('سيارات، شرطة, mta, , maps'), ['سيارات', 'شرطة', 'mta', 'maps']);
    const many = parseTags('a,b,c,d,e,f,g,h,i,j');
    assert.equal(many.length, 8);
  });

  it('formats dates cleanly in Arabic and English', () => {
    const ms = Date.UTC(2026, 0, 15);
    assert.ok(formatShortDate(ms, 'en').includes('2026'));
    assert.ok(formatShortDate(ms, 'ar').length > 0);
  });
});
