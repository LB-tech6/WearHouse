//A broken link shows "page not found" instead of a blank page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';

const page = openFakePage(() => []);
const { initRouter } = await import('../../js/router.js');
initRouter();
await page.takeHtml();

async function open(hash) {
    window.location.hash = hash;
    for (const listener of window.listeners.hashchange) listener();
    return page.takeHtml();
}

for (const hash of ['#/skin/%', '#/sticker/%E0%A4%A', '#/collectible/agents/%zz', '#/explore/crate/100%', '#/explore/collectible/nothing', '#/explore/collectible/constructor']) {
    test(`${hash} is not found`, async () => {
        const html = await open(hash);
        assert.match(html, /Page not found/);
        assert.doesNotMatch(html, /Loading/);
    });
}

test('links still work after a broken one', async () => {
    await open('#/skin/%');
    assert.match(await open('#/inventory'), /Inventory/);
    assert.match(await open('#/explore/crate/100%25'), /100%/);
    assert.match(await open('#/explore/collectible/agents'), /Agents/);
});

test('page names that every JavaScript object has are not mistaken for pages', async () => {
    const home = await open('#/no-such-page');
    assert.ok(home.length > 0);
    assert.equal(await open('#/constructor'), home);
    assert.match(await open('#/collectible/constructor/1'), /Unknown collectible type/);
});
