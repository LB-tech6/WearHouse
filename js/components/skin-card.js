//The card used for every item in a grid: skins, stickers, agents, charms and the rest.
import { getPrices, getItemPrice } from '../api/prices.js';
import { priceSpan } from '../utils/currency.js';
import { escapeHtml } from '../utils/escape.js';
import { rarityStyle } from '../utils/rarity.js';

//what a price slot shows until fillPrices() puts the real number in
const PRICE_LOADING = '<span class="price-loading">…</span>';
export const PRICE_SLOT = `<p class="skin-card-price">${PRICE_LOADING}</p>`;

//  data      - the data-* attributes that say which item this is, for the link and the price lookup
//  label     - the small line above the name, e.g. the weapon
//  hasPrice  - false for the few items that can never be looked up
export function itemCard({ data, name, label, image, rarity, minFloat, maxFloat, hasPrice = true }) {
    const attributes = Object.entries(data).map(([key, value]) => `data-${key}="${escapeHtml(value)}"`).join(' ');
    const fullName = escapeHtml(label ? `${label} | ${name}` : name);
    return `
    <div class="skin-card" ${attributes} style="${rarityStyle(rarity?.color)}">
        ${rarity ? `<span class="skin-rarity">${escapeHtml(rarity.name)}</span>` : ''}
        ${image ? `<img class="skin-img" loading="lazy" src="${escapeHtml(image)}" alt="${fullName}">` : '<div class="skin-img-placeholder"></div>'}
        ${label ? `<span class="skin-weapon">${escapeHtml(label)}</span>` : ''}
        <p class="skin-name">${escapeHtml(name)}</p>
        ${minFloat != null ? `
        <div class="wear-bar" data-tooltip="Float range: ${escapeHtml(minFloat)} – ${escapeHtml(maxFloat)}">
            <span class="wear-bar-marker" style="left: ${Number(minFloat) * 100}%"></span>
            <span class="wear-bar-marker" style="left: ${Number(maxFloat) * 100}%"></span>
        </div>` : ''}
        <div class="skin-card-prices">
            ${hasPrice ? PRICE_SLOT : ''}
            ${data.def != null ? '<p class="skin-card-price-stattrak"></p>' : ''}
        </div>
    </div>`;
}

//the card for one skin from data/skins.json
export function skinCard(skin) {
    const special = skin.category === 'Knives' || skin.category === 'Gloves';
    return itemCard({
        ...skin,
        data: { def: skin.defIndex, paint: skin.paintIndex },
        label: special ? `★ ${skin.weapon}` : skin.weapon,
        name: `${skin.name ?? 'Vanilla'}${skin.phase ? ` | ${skin.phase}` : ''}`,
    });
}

//the lowest price across every wear, or null if this version has never had one
function lowest(grid, variant) {
    const prices = Object.values(grid ?? {}).map(variants => variants[variant]).filter(price => price != null);
    return prices.length ? Math.min(...prices) : null;
}

//A price that doesn't exist leaves its slot empty
function showPrice(slot, label, price) {
    if (slot) slot.innerHTML = price == null ? '' : `<span class="skin-card-price-label">${label}</span> ${priceSpan(price)}`;
}

//Cards appear straight away and this adds each price as it arrives, so one slow lookup doesn't hold up the grid.
//Which price a card needs is read off its data-* attributes: a skin has def and paint, everything else has one id.
export function fillPrices(root) {
    root?.querySelectorAll('.skin-card, .case-hero-card').forEach(async card => {
        const { def, paint, stickerId, id } = card.dataset;
        const slot = card.querySelector('.skin-card-price');
        const stattrakSlot = card.querySelector('.skin-card-price-stattrak');
        try {
            if (def != null) {
                const grid = await getPrices(Number(def), Number(paint));
                showPrice(slot, 'From', lowest(grid, 'normal'));
                showPrice(stattrakSlot, 'StatTrak™', lowest(grid, 'stattrak'));
            } else if ((stickerId ?? id) != null) {
                showPrice(slot, 'From', await getItemPrice(stickerId ?? id));
            }
        } catch {
            showPrice(slot, 'From', null); //no prices at all is better than dots that never go away
        }
    });
}

export function attachSkinCardNav(grid) {
    grid.addEventListener('click', e => {
        const card = e.target.closest('.skin-card');
        if (!card) return;
        const { def, paint, stickerId, slug, id } = card.dataset;
        if (def) window.location.hash = '#/skin/' + def + '-' + paint;
        else if (stickerId) window.location.hash = '#/sticker/' + stickerId;
        else if (slug && id) window.location.hash = '#/collectible/' + slug + '/' + id;
    });
}
