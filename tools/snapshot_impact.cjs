/* What a refreshed sheet means for users and for the reviewed benchmark.
 *
 *   node tools/snapshot_impact.cjs            compare against the last commit
 *   node tools/snapshot_impact.cjs --accept   record that the listed reviews were re-checked
 *
 * --base=FILE compares against another dataset. Accepting only stamps the
 * reviews with the new dataset hash. It never edits a label, and it refuses
 * while a review cites a unit the sheet no longer contains.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { root, readJson, loadDataset, validateData } = require('../tests/helpers.js');
const { buildIndex, match } = require('../src/matcher.js');
const { reviewKey, citedIdentities } = require('./benchmark.cjs');

const SNAPSHOT = 'tests/fixtures/sample_psu_data.json';
const REVIEWS = ['tests/benchmark/reviews.json', 'tests/benchmark/holdout-reviews.json'];
const SAMPLES = ['tests/benchmark/sample.json', 'tests/benchmark/holdout.json'];
const STOREFRONTS = ['tests/fixtures/pcpp-products.json', 'tools/tweakers_seed.json'];

function badge(result) {
    if (!result) return 'no badge';
    return `${result.entry.tier}${result.entry.is_limited ? '*' : ''}${result.band === 'likely' ? '?' : ''}`;
}

function computeImpact({ before, after, rules, products, reviews }) {
    const oldIndex = buildIndex(before, rules);
    const newIndex = buildIndex(after, rules);
    const badges = [];
    for (const product of products) {
        const was = match(product.name, product, oldIndex, rules);
        const now = match(product.name, product, newIndex, rules);
        if (badge(was) !== badge(now)) {
            badges.push({ name: product.name, wattage: product.wattage || null, was: badge(was), now: badge(now), model: now ? now.entry.model : null });
        }
    }
    const known = new Set(before.map(reviewKey));
    const present = new Set(after.map(reviewKey));
    // A label can only become wrong through a unit the reviewer never saw, so
    // match each reviewed product against the new units alone.
    const unseen = buildIndex(after.filter((entry) => !known.has(reviewKey(entry))), rules);
    const missing = [];
    const recheck = [];
    for (const { review, product } of reviews) {
        for (const identity of citedIdentities(review)) {
            if (!present.has(reviewKey(identity))) missing.push({ id: review.id, name: review.productName, cites: identity.model });
        }
        const result = match(product.name, product, unseen, rules);
        if (result) recheck.push({ id: review.id, name: review.productName, status: review.status, candidate: result.entry.model });
    }
    return { badges, missing, recheck };
}

// Sheet and storefront text is third-party input that ends up in a GitHub issue.
const plain = (text) => String(text ?? '-').replace(/[`\r\n]/g, ' ').slice(0, 160);

function report(impact, diff) {
    const lines = [];
    const section = (title, items, render) => {
        lines.push(`${title}: ${items.length}`);
        items.forEach((item) => lines.push(`  ${render(item)}`));
        lines.push('');
    };
    if (diff) {
        const unit = (entry) => plain(`${entry.brand} ${entry.model} ${entry.wattage || ''} ${entry.tier}${entry.is_limited ? '*' : ''}`);
        section('Units added to the sheet', diff.added, unit);
        section('Units removed from the sheet', diff.removed, unit);
        section('Units changed in the sheet', diff.changed, (entry) => plain(`${entry.brand} ${entry.model} ${entry.wattage || ''}`)
            + Object.entries(entry.changes).map(([field, [was, now]]) => `\n      ${field}: ${plain(was)} -> ${plain(now)}`).join(''));
    }
    section('Saved products whose badge changes', impact.badges, (item) => plain(`${item.name} (${item.wattage}W): ${item.was} -> ${item.now} [${item.model}]`));
    section('Reviews citing a unit that is gone (fix these labels)', impact.missing, (item) => plain(`${item.id} ${item.name}: ${item.cites}`));
    section('Reviews a new unit might affect (re-check these labels)', impact.recheck, (item) => plain(`${item.id} ${item.name} (${item.status}): ${item.candidate}`));
    return lines.join('\n').trimEnd();
}

function committedDataset() {
    return JSON.parse(execFileSync('git', ['show', `HEAD:${SNAPSHOT}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }));
}

function main() {
    const base = process.argv.find((arg) => arg.startsWith('--base='));
    const current = loadDataset(path.join(root, SNAPSHOT));
    const files = REVIEWS.map((file) => ({ file: path.join(root, file), content: readJson(path.join(root, file)) }));
    const products = new Map(SAMPLES.flatMap((file) => readJson(path.join(root, file)).records).map((product) => [product.id, product]));
    const impact = computeImpact({
        before: validateData(base ? readJson(base.slice('--base='.length)) : committedDataset()),
        after: current.data,
        rules: readJson(path.join(root, 'data/normalization_rules.json')),
        products: STOREFRONTS.flatMap((file) => readJson(path.join(root, file))),
        reviews: files.flatMap(({ content }) => content.records).map((review) => ({ review, product: products.get(review.id) }))
    });
    console.log(report(impact, base ? null : readJson(path.join(root, 'tests/fixtures/sheet/diff.json'))));
    if (!process.argv.includes('--accept')) return;
    if (impact.missing.length) {
        console.error('\nNot accepted: some reviews cite units that are no longer in the sheet.');
        process.exitCode = 1;
        return;
    }
    for (const { file, content } of files) {
        content.datasetSha256 = current.sha256;
        fs.writeFileSync(file, JSON.stringify(content, null, 2) + '\n');
    }
    console.log('\nReviews now refer to this snapshot.');
}

if (require.main === module) main();
module.exports = { computeImpact, report };
