//The card every grid uses: one main price, StatTrak underneath. A missing price is left out, unless both are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';

const RARITY = { name: 'Covert', color: '#eb4b4b' };
const skin = (name, extra) => ({ weapon: 'AK-47', name, rarity: RARITY, defIndex: 7, image: 'https://cdn.cs2c.app/ak.png', minFloat: 0, maxFloat: 1, stattrak: true, souvenir: true, category: 'Rifles', ...extra });

const page = openFakePage(url => ({
    '/api/prices': {
        '7:1': { data: { FN: { normal: 50, stattrak: 90 }, BS: { normal: 26.58, stattrak: 41 } } },
        '7:2': { data: { FN: { normal: 12 } } },
        '7:3': { data: { FN: { stattrak: 30 } } },
    },
    '/api/item-prices': { 5: { data: 3.4 } },
}[url]));
const { fillPrices, itemCard, skinCard } = await import('../../js/components/skin-card.js');
const { rarityStyle } = await import('../../js/utils/rarity.js');

//fills in one card's prices and returns the text of its two slots
async function pricesOn(dataset) {
    const slots = { '.skin-card-price': { innerHTML: '…' }, '.skin-card-price-stattrak': { innerHTML: '' } };
    fillPrices({ querySelectorAll: () => [{ dataset, querySelector: name => slots[name] }] });
    await page.takeHtml();
    return Object.values(slots).map(slot => slot.innerHTML.replace(/<[^>]*>/g, ''));
}

test('the main price is the lowest normal one, with StatTrak underneath', async () => {
    assert.deepEqual(await pricesOn({ def: '7', paint: '1' }), ['From $26.58', 'StatTrak™ $41.00']);
});

test('a price that does not exist is left out', async () => {
    assert.deepEqual(await pricesOn({ def: '7', paint: '2' }), ['From $12.00', '']);
    assert.deepEqual(await pricesOn({ def: '7', paint: '3' }), ['', 'StatTrak™ $30.00']);
    assert.deepEqual(await pricesOn({ id: '5' }), ['From $3.40', '']);
});

test('a card with no price at all says so', async () => {
    assert.deepEqual(await pricesOn({ def: '7', paint: '4' }), ['No price yet', '']);
    assert.deepEqual(await pricesOn({ id: '6' }), ['No price yet', '']);
    assert.match(itemCard({ data: { 'sticker-id': 1 }, name: 'x', hasPrice: false }), /No price yet/);
});

test('no card says a price is unavailable, or offers a Souvenir price', () => {
    const html = skinCard(skin('Redline', { paintIndex: 1 }));
    assert.doesNotMatch(html, /unavailable|souvenir/i);
    assert.match(html, /AK-47 \| Redline/);
});

test('knives without a finish are called Vanilla, and phases are shown', () => {
    assert.match(skinCard(skin(null, { category: 'Knives', paintIndex: 0 })), /★ AK-47[\s\S]*Vanilla/);
    assert.match(skinCard(skin('Doppler', { phase: 'Ruby', paintIndex: 1 })), /Doppler \| Ruby/);
});

test('nothing in the catalog can break out of a card', () => {
    const nasty = '"><img src=x onerror=alert(1)>';
    const html = itemCard({ data: { id: nasty }, name: nasty, label: nasty, image: nasty, rarity: { name: nasty, color: nasty }, minFloat: nasty, maxFloat: nasty });
    assert.equal(html.match(/<img/g).length, 1); //the card's own picture
    assert.doesNotMatch(html, /<[^>]*\sonerror=[^>"]*>/);
    assert.equal(rarityStyle('red; background: url(//evil.example)'), '--rarity: #a855f7');
    assert.equal(rarityStyle(undefined), '--rarity: #a855f7');
});
