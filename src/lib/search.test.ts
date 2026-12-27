import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  expandSearchToken,
  matchesTokenGroups,
  normalizeSearchText,
  tokenizeSearchGroups,
} from './search';

describe('search normalization & bilingual synonym engine', () => {
  it('normalizes Arabic hamza, taa marbuta, alif maqsura, and diacritics', () => {
    assert.equal(normalizeSearchText('أبْوابُ المَدِينَةِ'), 'ابواب المدينه');
    assert.equal(normalizeSearchText('إنتروهات_جديدة-2026'), 'انتروهات جديده 2026');
    assert.equal(normalizeSearchText('على مُستوى'), 'علي مستوي');
  });

  it('expands Arabic and English synonym families across languages', () => {
    const carExpansions = expandSearchToken('سيارة');
    assert.ok(carExpansions.includes('car'));
    assert.ok(carExpansions.includes('vehicles'));

    const mechExpansions = expandSearchToken('ميكانيكي');
    assert.ok(mechExpansions.includes('garage'));
    assert.ok(mechExpansions.includes('mechanic'));
  });

  it('strips Arabic definite article when matching', () => {
    const groups = tokenizeSearchGroups('الشرطة');
    assert.equal(matchesTokenGroups(normalizeSearchText('مركز police الرئيسي'), groups), true);
  });

  it('matches multi-token queries requiring every group', () => {
    const groups = tokenizeSearchGroups('سيارة شرطة');
    assert.equal(matchesTokenGroups(normalizeSearchText('lapd police car #596'), groups), true);
    assert.equal(matchesTokenGroups(normalizeSearchText('house interior #12'), groups), false);
  });

  it('handles numeric model IDs and slash-prefixed commands', () => {
    const idGroups = tokenizeSearchGroups('400');
    assert.equal(matchesTokenGroups('landstalker 400 vehicle', idGroups), true);

    const cmdGroups = tokenizeSearchGroups('/veh');
    assert.equal(matchesTokenGroups('spawn vehicle cmd veh', cmdGroups), true);
  });
});
