//The home page only shows things that are really in the data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openFakePage } from './fake-page.js';

const data = name => JSON.parse(fs.readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf-8'));
const skins = data('skins');
openFakePage();
const { FEATURED_SKINS, featuredSkins, newestCollections, renderHome } = await import('../../js/pages/home.js');

test('every featured skin is in the catalog, in the order they are listed', () => {
    assert.deepEqual(featuredSkins(skins).map(s => `${s.weapon} | ${s.name}`), FEATURED_SKINS);
});

test('a misspelled featured skin is skipped, not shown broken', () => {
    const [first] = featuredSkins(skins);
    assert.equal(featuredSkins(skins.filter(s => s !== first)).length, FEATURED_SKINS.length - 1);
});

test('the newest collections come first, with the right number of skins', () => {
    const newest = newestCollections(skins);
    const dates = newest.map(c => c.releaseDate);
    assert.deepEqual(dates, [...dates].sort().reverse());
    assert.equal(dates[0], skins.filter(s => s.collection).map(s => s.releaseDate).sort().at(-1));
    for (const { name, count } of newest) assert.equal(count, skins.filter(s => s.collection?.name === name).length);
});

test('collection names and pictures are escaped', async () => {
    const attack = '"><img src=x onerror=alert(1)>';
    const page = openFakePage(url => (url.includes('skins.json')
        ? [{ weapon: 'x', name: 'y', releaseDate: '2099-01-01', collection: { name: attack, image: attack } }]
        : []));
    await renderHome();
    const html = await page.takeHtml();
    assert.match(html, /collection-link-name/);
    assert.doesNotMatch(html, /<img src=x/);
});
