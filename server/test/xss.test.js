//Text from outside (the URL, the catalog files, the price API, Steam) must be shown as text, never run as HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openFakePage } from './fake-page.js';

//breaks out of a quoted attribute, then adds an image whose error handler would run as script
const ATTACK = `"'><img src=x onerror=alert(1)>`;
const RUNS = /<img src=x/;
const SHOWN_AS_TEXT = /&lt;img src=x onerror=alert\(1\)&gt;/;

//adds the attack to every piece of text in a record. `type` is left alone because the pages filter on it, and
//both halves of "weapon | skin" names get it, so they still match the separate weapon and skin names elsewhere
function poison(value, key) {
    if (typeof value === 'string') return key === 'type' ? value : value.split(' | ').map(part => part + ATTACK).join(' | ');
    if (Array.isArray(value)) return value.map(item => poison(item, key));
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, poison(v, k)]));
    }
    return value;
}

const firstRecord = (file, matches = () => true) =>
    JSON.parse(fs.readFileSync(new URL(`../../data/${file}`, import.meta.url), 'utf-8')).find(matches);

const rarity = { name: 'Covert', color: '#eb4b4b' };
const image = 'https://cdn.steamstatic.com/x.png';
const knife = { id: 'skin-2', name: '★ Bowie Knife | Lore', image, rarity, phase: 'Phase 1' };
const crate = (type, name) => ({
    id: `crate-${name}`, name, type, image, rarity, def_index: '1', contains: [{ id: 'skin-1', name: 'AK-47 | Redline', image, rarity }],
});

//the trade-up page only offers skins with a rarity it recognises, so one skin keeps its real rarity name
const tradeable = poison(firstRecord('skins.json', s => s.weapon === 'AK-47' && s.name === 'Redline'));
tradeable.rarity.name = 'Covert';

const catalog = {
    'data/skins.json': [poison(firstRecord('skins.json')), tradeable],
    'data/weapons.json': Object.fromEntries(['knives', 'gloves', 'pistols', 'smgs', 'rifles', 'heavy']
        .map(category => [category, [{ name: `AK-47${ATTACK}`, image: image + ATTACK }]])),
    'data/cs2capmarkets.json': { [`CSFloat${ATTACK}`]: { key: 'csfloat', logo: image + ATTACK } },
    '/data/crates.json': [poison(firstRecord('crates.json'))],
    'crates.json': poison([
        { ...crate('Case', 'Case'), contains_rare: [knife] },
        crate('Sticker Capsule', 'Capsule'),
        crate('Souvenir', 'Souvenir'),
    ]),
    'collections.json': poison([{ ...crate(undefined, 'Collection'), crates: [{ id: 'crate-Case', name: 'Case', image }] }]),
    '/api/prices': {},
    '/api/item-prices': {},
    '/api/me': { steam_id: '1', display_name: 'x', avatar: image + ATTACK, profile_url: null },
};
for (const type of ['agents', 'charms', 'patches', 'music-kits', 'graffiti', 'stickers', 'highlights']) {
    catalog[`data/${type}.json`] = [poison(firstRecord(`${type}.json`))];
}
catalog['data/collectibles.json'] = [poison(firstRecord('collectibles.json', c => c.type === 'Pin'))];

const market = poison({ price: 1, link: 'https://cs2c.app/r/csfloat/1' });
const page = openFakePage(url => {
    if (url.startsWith('/api/prices/')) return { FT: { normal: { csfloat: market, [`unknown${ATTACK}`]: market } } };
    if (url.startsWith('/api/item-prices/')) return { csfloat: market, [`unknown${ATTACK}`]: market };
    return catalog[url] ?? catalog[url.split('/').pop()];
});

const { renderExplorePage } = await import('../../js/pages/explore.js');
const { renderSkinDetail } = await import('../../js/pages/skin-detail.js');
const { renderStickerDetail } = await import('../../js/pages/sticker-detail.js');
const { renderCollectibleDetail } = await import('../../js/pages/collectible-detail.js');
const { renderTradeup } = await import('../../js/pages/tradeup.js');
const { renderHome } = await import('../../js/pages/home.js');
const { initSteamAuth } = await import('../../js/components/steam-auth.js');

function assertHarmless(html) {
    assert.doesNotMatch(html, RUNS);
    assert.match(html, SHOWN_AS_TEXT); //and the page really did show the text, rather than nothing at all
}

test('#/explore/<text> shows the text in the title and in the empty message', async () => {
    await renderExplorePage(ATTACK);
    const html = await page.takeHtml();
    assert.match(html, /<h1 class="explore-title">&quot;&#39;&gt;&lt;img src=x/);
    assert.match(html, /No skins available for &quot;&#39;&gt;&lt;img src=x/);
    assertHarmless(html);
});

test('#/explore/crate/<text> shows the text in the title and in the empty message', async () => {
    await renderExplorePage(`crate/${ATTACK}`);
    const html = await page.takeHtml();
    assert.match(html, /<h1 class="explore-title">&quot;&#39;&gt;&lt;img src=x/);
    assert.match(html, /Nothing found for &quot;&#39;&gt;&lt;img src=x/);
    assertHarmless(html);
});

test('#/explore/crate/<text>/golds shows the text in the title', async () => {
    await renderExplorePage(`crate/${ATTACK}/golds`);
    assertHarmless(await page.takeHtml());
});

test('the Steam avatar address cannot break out of its attribute', async () => {
    await initSteamAuth();
    assertHarmless(await page.takeHtml());
});

const id = file => catalog[`data/${file}.json`][0].id;
const PAGES = {
    'explore': () => renderExplorePage(null),
    'one weapon': () => renderExplorePage(catalog['data/skins.json'][0].weapon),
    'a case': () => renderExplorePage(`crate/Case${ATTACK}`),
    'a case\'s golds': () => renderExplorePage(`crate/Case${ATTACK}/golds`),
    'a collection': () => renderExplorePage(`crate/Collection${ATTACK}`),
    'a skin': () => renderSkinDetail(`${tradeable.defIndex}-${tradeable.paintIndex}`),
    'a sticker': () => renderStickerDetail(id('stickers')),
    'the trade-up picker': () => renderTradeup(),
};
for (const type of ['agents', 'charms', 'patches', 'music-kits', 'graffiti', 'highlights']) {
    PAGES[`all ${type}`] = () => renderExplorePage(`collectible/${type}`);
    //ids are split on "/" by the router, and the attack text has none, so it survives into the lookup
    PAGES[`one of ${type}`] = () => renderCollectibleDetail(`${type}/${id(type)}`);
}
PAGES['all pins'] = () => renderExplorePage('collectible/pins');
PAGES['one pin'] = () => renderCollectibleDetail(`pins/${id('collectibles')}`);

for (const [name, render] of Object.entries(PAGES)) {
    test(`hostile catalog data and market names are shown as text: ${name}`, async () => {
        await render();
        assertHarmless(await page.takeHtml());
    });
}

test('hostile marketplace names, logos and links are shown as text', async () => {
    await renderSkinDetail(`${tradeable.defIndex}-${tradeable.paintIndex}`);
    const html = await page.takeHtml();
    for (const name of ['CSFloat', 'unknown']) assert.match(html, new RegExp(`market-name">${name}&quot;&#39;&gt;&lt;img src=x`));
    assert.match(html, /class="market-row" href="[^"]*&lt;img src=x/);
    assertHarmless(html);
});

test('hostile catalog data is shown as text: a skin added to the trade-up', async () => {
    await renderTradeup();
    await page.takeHtml();
    const card = { dataset: { weapon: tradeable.weapon, name: tradeable.name, rarity: 'Covert' } };
    page.element('#tradeupGrid').fire('click', { target: { closest: () => card } });
    const html = await page.takeHtml();
    assert.match(html, /tradeup-card-right/);
    assertHarmless(html);
});

test('hostile catalog data is shown as text: the home page dropdowns and search results', async () => {
    renderHome();
    assertHarmless(await page.takeHtml());
    page.element('.search-input').fire('input', { target: { value: 'img' } });
    assertHarmless(await page.takeHtml(200)); //the search waits 120ms for typing to stop
});

test('hostile catalog data is shown as text: the explore page search', async () => {
    await renderExplorePage(null);
    await page.takeHtml();
    page.element('.sideBarSearch').fire('input', { target: { value: 'img' } });
    assertHarmless(await page.takeHtml());
});

//skipped on code from before the helper existed, so the tests above still report properly there
const escape = await import('../../js/utils/escape.js').catch(() => null);

test('descriptions keep the game\'s own formatting and nothing else', { skip: !escape }, () => {
    assert.equal(
        escape.descriptionHtml(`<b>Bold</b> <i>it's</i> A &amp; B\\n\\n<span style='color:#ffd700;'>gold</span><br><br/>end`),
        `<b>Bold</b> <i>it&#39;s</i> A &amp; B<br><br><span style="color:#ffd700">gold</span><br><br>end`
    );
    assert.equal(escape.descriptionHtml(`An heirloom. \\n\\n<br/><i>\\"family\\"</i>\\n- One\\n- Two`), 'An heirloom.<br><br><i>&quot;family&quot;</i><br>- One<br>- Two');
    assert.doesNotMatch(escape.descriptionHtml('<script>alert(1)</script><b onclick="alert(1)">x</b>'), /<script|<b /);
    assert.doesNotMatch(escape.descriptionHtml('&lt;script&gt;alert(1)&lt;/script&gt;'), /<script/);
    assert.doesNotMatch(escape.descriptionHtml(`<span style='color:red;background:url(//evil)'>x`), /<span/);
});

test('escapeHtml handles missing values', { skip: !escape }, () => {
    assert.equal(escape.escapeHtml(null), '');
    assert.equal(escape.escapeHtml(undefined), '');
    assert.equal(escape.escapeHtml(0), '0');
});
