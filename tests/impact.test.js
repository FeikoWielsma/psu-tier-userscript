const { test } = require('node:test');
const assert = require('node:assert/strict');
const { computeImpact, report } = require('../tools/snapshot_impact.cjs');
const { readJson, root } = require('./helpers.js');
const rules = readJson(`${root}/data/normalization_rules.json`);
const unit = (model, extra = {}) => ({ brand: 'Example', model, wattage: '850W', year: null, form_factor: null, efficiency: null,
    modularity: null, input_range: null, atx_version: null, tier: 'A', is_limited: false, ...extra });
const identity = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => !['tier', 'is_limited', 'source'].includes(key)));
const product = (name) => ({ name, wattage: 850 });
const review = (name, entry) => ({ product: product(name), review: { id: name, productName: name, status: entry ? 'rated' : 'unrated',
    sources: [], identities: entry ? [identity(entry)] : [] } });

test('moved rows and new tiers never invalidate a reviewed identity', () => {
    const alpha = unit('Alpha', { source: { gid: '1', row: 5 } });
    const impact = computeImpact({ before: [alpha], after: [{ ...alpha, tier: 'C', source: { gid: '1', row: 90 } }], rules,
        products: [product('Example Alpha')], reviews: [review('Example Alpha', alpha)] });
    assert.deepEqual(impact.missing, []);
    assert.deepEqual(impact.recheck, []);
    assert.deepEqual(impact.badges, [{ name: 'Example Alpha', wattage: 850, was: 'A', now: 'C', model: 'Alpha' }]);
});

test('renamed units and newly rated products are listed for review', () => {
    const impact = computeImpact({ before: [unit('Alpha')], after: [unit('Alpha 2025', { year: '2025' }), unit('Beta')], rules, products: [],
        reviews: [review('Example Alpha', unit('Alpha')), review('Example Beta')] });
    assert.deepEqual(impact.missing.map((item) => item.name), ['Example Alpha']);
    assert.ok(impact.recheck.some((item) => item.name === 'Example Beta' && item.candidate === 'Beta'));
});

test('sheet text cannot break out of the issue code block', () => {
    const hostile = { badges: [], recheck: [], missing: [{ id: 'x', name: '```\n@someone', cites: 'y' }] };
    assert.doesNotMatch(report(hostile, null), /`|^@/m);
});
