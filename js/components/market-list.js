//The list of marketplaces on every item's own page: logo, name and price, cheapest first.
import { priceSpan } from '../utils/currency.js';
import { escapeHtml } from '../utils/escape.js';

const SHOWN_AT_FIRST = 8; //the same number as in .market-list in skin-detail.css

const OPENS_ELSEWHERE = `<svg class="market-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M7 17L17 7M9 7h8v8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

//  prices  - { csfloat: { price, link }, ... }
//  markets - from getMarkets(), for the names and logos
export function showMarketList(box, prices, markets) {
    const cheapestFirst = Object.entries(prices).sort((a, b) => a[1].price - b[1].price);
    const rows = cheapestFirst.map(([key, { price, link }]) => {
        const { name = key, logo } = markets[key] ?? {};
        const inner = `
            ${logo ? `<img class="market-logo" src="${escapeHtml(logo)}" alt="">` : '<span class="market-logo"></span>'}
            <span class="market-name">${escapeHtml(name)}</span>
            <span class="market-price">${priceSpan(price)}</span>`;
        //not every marketplace has a link
        return `<li>${link
            ? `<a class="market-row" href="${escapeHtml(link)}" target="_blank" rel="noopener">${inner}${OPENS_ELSEWHERE}</a>`
            : `<span class="market-row">${inner}</span>`}</li>`;
    });

    box.innerHTML = `
        <ol class="market-list">${rows.join('')}</ol>
        ${rows.length > SHOWN_AT_FIRST ? `<button class="btn market-list-more" type="button">Show all ${rows.length} marketplaces</button>` : ''}`;

    if (rows.length <= SHOWN_AT_FIRST) return;
    const more = box.querySelector('.market-list-more');
    more.addEventListener('click', () => {
        box.querySelector('.market-list').classList.add('market-list--all');
        box.querySelector(`li:nth-child(${SHOWN_AT_FIRST + 1}) a`)?.focus({ preventScroll: true }); //the button is about to go
        more.remove();
    });
}
