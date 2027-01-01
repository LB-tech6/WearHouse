//The parts that every item's own page has: its numbers, where it comes from, and its prices if it has no wears.
import { getItemMarkets } from '../api/prices.js';
import { getMarkets } from '../api/markets.js';
import { PRICE_DATE, showPriceDate } from './price-date.js';
import { showMarketList } from './market-list.js';
import { formatSupply, formatDate } from '../utils/format.js';
import { escapeHtml } from '../utils/escape.js';

//what a price area shows until the prices arrive, and when there aren't any
export const PRICE_LOADING = '<p class="price-note price-loading">…</p>';
export const NO_PRICES = '<p class="price-note">No prices yet.</p>';
export const PRICES_FAILED = '<p class="price-note">The prices didn\'t load. Please refresh the page.</p>';

//total supply is only ever populated for weapon skins, release date is populated much more broadly -
//each renders only when actually present
export function detailStats(item) {
    const stats = [
        item.totalSupply != null ? { label: 'Total Supply', value: formatSupply(item.totalSupply) } : null,
        item.releaseDate ? { label: 'Release Date', value: formatDate(item.releaseDate) } : null,
    ].filter(Boolean);
    if (!stats.length) return '';

    return `
    <div class="detail-stats">
        ${stats.map(s => `
        <div class="detail-stat-item">
            <span class="detail-stat-label">${s.label}</span>
            <span class="detail-stat-value">${escapeHtml(s.value)}</span>
        </div>`).join('')}
    </div>`;
}

export function foundIn(item) {
    if (!item.crates?.length) return '';
    return `
    <div class="detail-crates">
        <span class="detail-stat-label">Found In</span>
        <div class="detail-crates-row">
            ${item.crates.map(crate => `
            <span class="detail-crate-chip">
                ${crate.image ? `<img src="${escapeHtml(crate.image)}" alt="">` : ''}
                ${escapeHtml(crate.name)}
            </span>`).join('')}
        </div>
    </div>`;
}

//the box every item's prices go in
export const pricePanel = id => `
    <section class="price-panel">
        <div class="price-panel-head">
            <h2 class="price-panel-title">Prices</h2>
            ${PRICE_DATE}
        </div>
        <div id="${id}">${PRICE_LOADING}</div>
    </section>`;

export const ITEM_PRICES = pricePanel('itemPrices');

//Fills in ITEM_PRICES for something without wears: a sticker, agent, charm and so on. The bulk /api/item-prices
//only carries the cheapest number, so the full list is a separate request made only when the item's page opens.
export async function fillItemPrices(id) {
    showPriceDate();
    let prices, markets;
    try {
        [prices, markets] = await Promise.all([getItemMarkets(id), getMarkets()]);
    } catch {
        const box = document.getElementById('itemPrices');
        if (box) box.innerHTML = PRICES_FAILED;
        return;
    }
    const box = document.getElementById('itemPrices');
    if (!box) return; //went to another page while this was loading
    if (prices) showMarketList(box, prices, markets);
    else box.innerHTML = NO_PRICES;
}
