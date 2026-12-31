//An empty trade-up says what to do, and has no Reset button and no made-up looking zeros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';

const page = openFakePage(() => []);
const { renderTradeup } = await import('../../js/pages/tradeup.js');

test('an empty trade-up explains itself', async () => {
    await renderTradeup();
    const html = await page.takeHtml();
    assert.match(html, /Pick 10 skins of the same rarity from the list, or 5 Covert ones/);
    assert.match(html, /<button class="btn" id="tradeupReset" type="button" hidden>/);
    assert.match(html, /<div id="tradeup-outcomes" hidden><\/div>/);
    assert.doesNotMatch(html, /Profitability/);
});
