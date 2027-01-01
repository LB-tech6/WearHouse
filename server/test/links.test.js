//Cards, menus and search results are real links, so they open in a new tab and work with a keyboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openFakePage } from './fake-page.js';

const NAME = `Rock 'n' "Roll" 100% A/B <i>`; //every character that could break an address or its attribute
const image = 'https://cdn.steamstatic.com/x.png';
const rarity = { name: 'Covert', color: '#eb4b4b' };
const skin = { weapon: NAME, name: 'findme', defIndex: 7, paintIndex: 282, image, rarity, minFloat: 0, maxFloat: 1, collection: { name: NAME, image } };
const catalog = {
    'skins.json': [skin],
    'weapons.json': Object.fromEntries(['knives', 'gloves', 'pistols', 'smgs', 'rifles', 'heavy'].map(category => [category, [{ name: NAME, image }]])),
    'crates.json': [{ id: 'crate-1', name: NAME, type: 'Case', image, contains: [{ id: 'skin-1', name: `${NAME} | findme`, image, rarity }] }],
    'collections.json': [],
    'highlights.json': [{ id: 'highlight-1', name: 'findme highlight', image }],
};
const page = openFakePage(url => catalog[url.split('/').pop()] ?? []);
const links = await import('../../js/utils/links.js');
const { renderExplorePage } = await import('../../js/pages/explore.js');
const { renderHome } = await import('../../js/pages/home.js');

const unescape = html => html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function addresses(html, name) {
    const cards = html.match(new RegExp(`<\\w+[^>]*class="${name}[ "][^>]*>`, 'g')) ?? [];
    return cards.map(card => {
        assert.match(card, /^<a /);
        return unescape(card.match(/href="([^"]*)"/)[1]);
    });
}

test('a name with awkward characters comes back out of its address unchanged', () => {
    for (const link of [links.weaponLink, links.crateLink, links.stickerLink]) {
        assert.equal(decodeURIComponent(link(NAME).split('/').pop()), NAME);
    }
    assert.equal(links.goldsLink('A/B'), '#/explore/crate/A%2FB/golds');
    assert.equal(links.collectibleLink('pins', 'a/b'), '#/collectible/pins/a%2Fb');
    assert.equal(links.skinLink(7, 282), '#/skin/7-282');
});

test('Explore: weapons and cases are links', async () => {
    await renderExplorePage(null);
    const found = addresses(await page.takeHtml(), 'weapon-card');
    assert.ok(found.includes(links.weaponLink(NAME)));
    assert.ok(found.includes(links.crateLink(NAME)));
});

test('a weapon\'s skins are links', async () => {
    await renderExplorePage(NAME);
    assert.deepEqual(addresses(await page.takeHtml(), 'skin-card'), ['#/skin/7-282']);
});

test('the home page menus and search results are links to the right pages', async () => {
    renderHome();
    const menus = addresses(await page.takeHtml(), 'cat-weapon');
    assert.ok(menus.includes(links.weaponLink(NAME)));
    assert.ok(menus.includes(links.crateLink(NAME)));
    page.element('.search-input').fire('input', { target: { value: 'findme' } });
    const results = addresses(await page.takeHtml(200), 'search-result');
    assert.ok(results.includes('#/skin/7-282'));
    assert.ok(results.includes('#/collectible/highlights/highlight-1'));
});

test('the main menu is links, without the unfinished Inventory page', () => {
    const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf-8').replace(/<!--[\s\S]*?-->/g, '');
    assert.deepEqual(addresses(html, 'nav-btn'), ['#/', '#/tradeup', '#/explore', '#/armory']);
});
