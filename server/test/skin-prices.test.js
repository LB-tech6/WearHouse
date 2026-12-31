//The price list on a skin's own page says which marketplace, wear and version each price is for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';

const cards = {}; //what /api/prices gives the cards: the lowest price for each wear and version
const page = openFakePage(url => (url === '/api/prices' ? cards : undefined));
const { showSkinPrices } = await import('../../js/pages/skin-detail.js');
const { fillPrices } = await import('../../js/components/skin-card.js');

const redline = { minFloat: 0.1, maxFloat: 0.7 };
const MARKETS = { csfloat: { name: 'CSFloat' }, skinport: { name: 'Skinport' }, buff163: { name: 'BUFF163' } };
const at = price => ({ price, link: 'https://cs2c.app/r/x/1' });
const GRID = {
    MW: { normal: { csfloat: at(90) } },
    FT: { normal: { csfloat: at(42), skinport: at(40), buff163: at(44.5) }, stattrak: { skinport: at(80) } },
    BS: { normal: { csfloat: at(33) } },
};

async function show(...args) {
    showSkinPrices(page.element('#panel'), ...args);
    const html = await page.takeHtml(0);
    const text = found => found.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const all = pattern => [...html.matchAll(pattern)].map(match => text(match[0]));
    return {
        html,
        pressed: all(/<button[^>]*aria-pressed="true"[\s\S]*?<\/button>/g),
        wears: all(/<button class="wear-btn"[\s\S]*?<\/button>/g),
        rows: all(/<li>[\s\S]*?<\/li>/g),
    };
}

//the main price on this skin's card, given the same prices
async function cardPrice(grid) {
    cards['7:282'] = { data: Object.fromEntries(Object.entries(grid).map(([tier, versions]) => [tier, Object.fromEntries(
        Object.entries(versions).map(([version, prices]) => [version, Math.min(...Object.values(prices).map(({ price }) => price))]))])) };
    const slots = { '.skin-card-price': { innerHTML: '' }, '.skin-card-price-stattrak': { innerHTML: '' } };
    fillPrices({ querySelectorAll: () => [{ dataset: { def: '7', paint: '282' }, querySelector: name => slots[name] }] });
    await page.takeHtml();
    return (slots['.skin-card-price'].innerHTML || slots['.skin-card-price-stattrak'].innerHTML).match(/\$[\d.,]+/)[0];
}

test('it opens on the price the card shows', async () => {
    const opensOn = {
        'a worn one is cheapest': [GRID, 'Normal', 'Battle-Scarred $33.00'],
        'a clean one is cheapest': [{ FN: { normal: { csfloat: at(5) } }, FT: { normal: { csfloat: at(9) } } }, 'Factory New $5.00'],
        'StatTrak is cheaper, but the card leads with Normal': [{ FN: { normal: { csfloat: at(50) }, stattrak: { csfloat: at(20) } } }, 'Normal', 'Factory New $50.00'],
        'only StatTrak has a price': [{ MW: { stattrak: { csfloat: at(70) } }, WW: { stattrak: { csfloat: at(60) } } }, 'Well-Worn $60.00'], //one version, so no buttons to switch it
    };
    for (const [why, [grid, ...expected]] of Object.entries(opensOn)) {
        const { pressed } = await show(redline, grid, MARKETS);
        assert.deepEqual(pressed, expected, why);
        assert.ok(pressed.at(-1).endsWith(await cardPrice(grid)), why);
    }
});

test('the list is cheapest marketplace first, with names', async () => {
    const { pressed, wears, rows } = await show(redline, GRID, MARKETS, 'normal', 'FT');
    assert.deepEqual(pressed, ['Normal', 'Field-Tested $40.00']);
    assert.deepEqual(rows, ['Skinport $40.00', 'CSFloat $42.00', 'BUFF163 $44.50']);
    //Factory New is missing because this skin can't be that clean. Well-Worn exists, but nobody is selling one
    assert.deepEqual(wears, ['Minimal Wear $90.00', 'Field-Tested $40.00', 'Well-Worn No price', 'Battle-Scarred $33.00']);
});

test('the buttons switch wear and version', async () => {
    assert.deepEqual((await show(redline, GRID, MARKETS, 'normal', 'BS')).rows, ['CSFloat $33.00']);
    const stattrak = await show(redline, GRID, MARKETS, 'stattrak', 'BS'); //no StatTrak in Battle-Scarred, so not that one
    assert.deepEqual(stattrak.pressed, ['StatTrak™', 'Field-Tested $80.00']);
    assert.deepEqual(stattrak.rows, ['Skinport $80.00']);
    assert.match(stattrak.html, /StatTrak™ Field-Tested on 1 marketplace</);
});

test('there is no StatTrak button when there are no StatTrak prices', async () => {
    assert.doesNotMatch((await show(redline, { FT: { normal: { csfloat: at(1) } } }, MARKETS)).html, /StatTrak/);
});

test('knives without a finish have prices too', async () => {
    const { pressed, rows } = await show({ minFloat: null, maxFloat: null }, { 'Not Painted': { normal: { csfloat: at(300) } } }, MARKETS);
    assert.deepEqual(pressed, ['Vanilla $300.00']);
    assert.deepEqual(rows, ['CSFloat $300.00']);
});

test('a skin with no prices says so', async () => {
    assert.match((await show(redline, {}, MARKETS)).html, /No prices yet/);
});
