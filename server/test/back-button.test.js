//Back buttons must be normal listeners, not onclick="..." attributes, so nothing in a URL can end up inside code
//and the Content Security Policy can block inline scripts completely.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openFakePage } from './fake-page.js';

const page = openFakePage(url => (/crates|collections/.test(url) && !url.startsWith('/') ? [] : {
    'data/skins.json': [], 'data/stickers.json': [], 'data/agents.json': [],
}[url]));
const { renderExplorePage } = await import('../../js/pages/explore.js');
const { renderSkinDetail } = await import('../../js/pages/skin-detail.js');
const { renderStickerDetail } = await import('../../js/pages/sticker-detail.js');
const { renderCollectibleDetail } = await import('../../js/pages/collectible-detail.js');

const pressBack = selector => page.element(selector).fire('click', {
    target: { closest: wanted => (wanted === '.explore-back' ? {} : null) },
});

test('no HTML in the site has an inline event handler', () => {
    const js = new URL('../../js/', import.meta.url);
    const files = fs.readdirSync(js, { recursive: true }).filter(name => name.endsWith('.js')).map(name => new URL(name, js));
    files.push(new URL('../../index.html', import.meta.url));
    const found = files.flatMap(file => fs.readFileSync(file, 'utf-8').split('\n')
        .filter(line => /\son[a-z]+\s*=\s*["'`]/i.test(line)).map(line => line.trim()));
    assert.deepEqual(found, []);
});

test('back on a golds page goes to the case, whatever the case is called', async () => {
    for (const name of ['Dreams & Nightmares Case', `'-alert(1)-'`]) {
        await renderExplorePage(`crate/${name}/golds`);
        pressBack('.explore-layout');
        assert.equal(window.location.hash, '#/explore/crate/' + encodeURIComponent(name));
        page.element('.explore-layout').listeners = {}; //a real page gets a new element each time it renders
    }
});

test('back on a weapon page goes to the explore page', async () => {
    await renderExplorePage('AK-47');
    pressBack('.explore-layout');
    assert.equal(window.location.hash, '#/explore');
});

for (const [name, render] of Object.entries({
    skin: () => renderSkinDetail('1-1'),
    sticker: () => renderStickerDetail('1'),
    collectible: () => renderCollectibleDetail('agents/1'),
    'unknown collectible type': () => renderCollectibleDetail('nope/1'),
})) {
    test(`back goes back once: ${name}`, async () => {
        page.backs = 0;
        await render();
        assert.match(await page.takeHtml(), /class="explore-back"/);
        pressBack('.skin-detail-page');
        assert.equal(page.backs, 1);
        page.element('.skin-detail-page').listeners = {};
    });
}
