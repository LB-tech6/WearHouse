import { getSkins } from '../api/skins.js'
import { getCollections } from '../api/collections.js';
import { getCases } from '../api/crates.js';
import { getPrices } from '../api/prices.js';
import { priceSpan, applyPrice, toUsd } from '../utils/currency.js';
import { PRICE_DATE, showPriceDate } from '../components/price-date.js';
import { WEAR_TIERS, wearTiersFor } from '../utils/wear-tiers.js';
import { escapeHtml } from '../utils/escape.js';
import { isPlainClick, skinLink } from '../utils/links.js';
import { tradeupMoney } from '../utils/tradeup-money.js';
import { rarityStyle } from '../utils/rarity.js';
import {
    computeGoldOutcomes, computeStandardOutcomes, parseRareItemName,
    TradeUpValidationError, GOLD_INPUT_COUNT, STANDARD_INPUT_COUNT, assertOutcomesSumToOne,
} from '../utils/tradeup-probability.js';


const RARITY_RANK = {
    'Covert': 1,
    'Classified': 2,
    'Restricted': 3,
    'Mil-Spec Grade': 4,
    'Industrial Grade': 5,
    'Consumer Grade': 6,
};
const GOLD_RANK = 0;
const BATCH_SIZE = 50;

//snapshot of the right panel, taken right before navigating away to a skin's detail page so pressing back
//can restore it - cleared once restored (or on an explicit reset) so a later fresh visit starts blank again
let savedTradeupState = null;

function saveTradeupState() {
    const cards = [...document.querySelectorAll('#tradeup-right .tradeup-card-right')];
    if (!cards.length) { savedTradeupState = null; return; }
    savedTradeupState = {
        category: currentCategory(),
        cards: cards.map(card => ({
            weapon: card.dataset.weapon,
            name: card.dataset.name,
            float: parseFloat(card.querySelector('.tradeup-float-input')?.value) || 0,
        })),
    };
}

//same breakpoints WEAR_TIERS already defines (0.07/0.15/0.38/0.45) - reused instead of a second copy so this can't
//drift out of sync, and so the returned key ('FN'/'MW'/...) matches exactly what getPrices()'s data is keyed by
function tierKeyForFloat(float) {
    return (WEAR_TIERS.find(t => float < t.max) || WEAR_TIERS[WEAR_TIERS.length - 1]).key;
}

//a skin's name with the wear its price is for, e.g. "AK-47 | Redline (Field-Tested)"
function nameWithWear(name, float) {
    return `${name} (${WEAR_TIERS.find(t => t.key === tierKeyForFloat(float)).label})`;
}

//rounds to at most 5 decimals without padding trailing zeros (0.02000 -> 0.02, 0.123456 -> 0.12346) -
//converting back to a number drops them since numbers don't carry formatting, only their string form does
function formatFloat(n) {
    return Number(n.toFixed(5));
}

//cheapest price for a given wear-tier/variant cell. /api/prices already returns the minimum across
//markets, so this is a plain lookup - the per-market breakdown only ships to the detail pages now.
function cheapestPrice(prices, tierKey, variant = 'normal') {
    return prices?.[tierKey]?.[variant] ?? null;
}

//low/high across only the wear tiers this specific skin can actually reach (wearTiersFor) - a skin capped at
//maxFloat 0.08 (many knives) should never show a Battle-Scarred price it can't actually produce. Either side can
//come back null if none of the reachable tiers have price data at all.
function priceRangeFor(skin, prices, variant = 'normal') {
    const tierPrices = wearTiersFor(skin).map(t => cheapestPrice(prices, t.key, variant)).filter(p => p !== null);
    return tierPrices.length ? { low: Math.min(...tierPrices), high: Math.max(...tierPrices) } : { low: null, high: null };
}

//reads the Category field straight off the DOM (same pattern as rarity/collection elsewhere in this file) rather
//than tracking a separate variable, so it can never drift out of sync with what's actually selected
function currentCategory() {
    return document.querySelector('#tfCategory .custom-select-opt.active')?.dataset.value || 'Normal';
}

//real CS2 trade-up float formula: average how "worn" the 10 inputs are, each relative to its OWN float range
//(0 = pristine, 1 = maximally worn, independent of which skins they actually are), then average those 10 fractions
function averageInputFraction(inputs) {
    const sum = inputs.reduce((total, { float, minFloat, maxFloat }) =>
        total + (float - minFloat) / (maxFloat - minFloat), 0);
    return sum / inputs.length;
}

//maps that average fraction onto a specific output skin's own float range
function calculateOutcomeFloat(inputs, outputMinFloat, outputMaxFloat) {
    const fraction = averageInputFraction(inputs);
    return outputMinFloat + fraction * (outputMaxFloat - outputMinFloat);
}

document.addEventListener('click', e => {
    if (e.target.closest('.tf-field--select')) return;
    document.querySelectorAll('.tradeup-toolbar .tf-field--select.open, .tradeup-toolbar .custom-select-list.open, .tradeup-toolbar .tf-select-btn.open')
        .forEach(el => el.classList.remove('open'));
});


//one toolbar dropdown field - same custom-select look as the header's locale/currency pickers, not the browser's native <select> popup.
//searchable fields (lots of options, e.g. Collection) also get a hidden search input that replaces the button while open
function renderDropdownField(id, label, options, searchable = false) {
    const opts = options.map((opt, i) =>
        `<button class="custom-select-opt${i === 0 ? ' active' : ''}" data-value="${opt}" type="button">${opt}</button>`
    ).join('');
    return `
    <div class="tf-field tf-field--select" id="${id}">
        <label class="tf-label">${label}:</label>
        <button class="tf-select-btn" type="button">
            <span class="tf-select-val">${options[0]}</span>
            <svg class="select-chevron" viewBox="0 0 24 24" fill="none">
                <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        </button>
        ${searchable ? `<input class="tf-select-search" type="text" placeholder="Search ${label.toLowerCase()}..." autocomplete="off">` : ''}
        <div class="custom-select-list">${opts}</div>
    </div>`;
}

//opens/closes one dropdown field and shows the clicked option. onSelect is optional - only fields that need to
//actually affect what's shown (like Rarity) pass one; the rest stay purely visual. searchable swaps the button for a
//live-filtering text input while the field is open (only worth it for fields with lots of options, like Collection)
function wireDropdown(fieldEl, onSelect, searchable = false) {
    if (!fieldEl) return;
    const btn = fieldEl.querySelector('.tf-select-btn');
    const val = fieldEl.querySelector('.tf-select-val');
    const list = fieldEl.querySelector('.custom-select-list');
    const search = fieldEl.querySelector('.tf-select-search');

    function openList() {
        document.querySelectorAll('.tradeup-toolbar .tf-field--select.open').forEach(f => {
            if (f !== fieldEl) f.classList.remove('open');
        });
        document.querySelectorAll('.tradeup-toolbar .custom-select-list.open').forEach(l => {
            if (l !== list) l.classList.remove('open');
        });
        list.classList.add('open');
        btn.classList.add('open');
        fieldEl.classList.add('open');
        if (search) {
            search.value = '';
            list.querySelectorAll('.custom-select-opt').forEach(o => o.style.display = ''); //clear any filter from last time it was open
            search.focus();
        }
    }

    function closeList() {
        list.classList.remove('open');
        btn.classList.remove('open');
        fieldEl.classList.remove('open');
    }

    //listens on the whole field, not just the button, so clicking anywhere in the box (padding included) opens it
    fieldEl.addEventListener('click', e => {
        if (e.target.closest('.custom-select-opt')) return; //handled separately below
        if (e.target === search) return; //typing/clicking in the search box shouldn't toggle the dropdown closed
        e.stopPropagation();
        list.classList.contains('open') ? closeList() : openList();
    });

    list.addEventListener('click', e => {
        const opt = e.target.closest('.custom-select-opt');
        if (!opt) return;
        list.querySelectorAll('.custom-select-opt').forEach(o => o.classList.remove('active'));
        opt.classList.add('active');
        val.textContent = opt.textContent;
        closeList();
        onSelect?.(opt.dataset.value);
    });

    if (search) {
        search.addEventListener('click', e => e.stopPropagation());
        search.addEventListener('input', e => {
            const query = e.target.value.trim().toLowerCase();
            list.querySelectorAll('.custom-select-opt').forEach(o => {
                o.style.display = o.textContent.toLowerCase().includes(query) ? '' : 'none';
            });
        });
    }
}


//one tradeupable skin's card - same shape as explore.js's skin-card, plus the collection's own image next to a shortened wear-bar
function renderTradeupCard(skin, collection, collectionImage) {
    const stattrakSuffix = currentCategory() === 'StatTrak' ? ' <sup class="stattrak-badge">StatTrak™</sup>' : '';
    return `
    <button type="button" class="skin-card tradeup-card" data-weapon="${escapeHtml(skin.weapon)}" data-name="${escapeHtml(skin.name)}" data-rarity="${escapeHtml(skin.rarity.name)}" style="${rarityStyle(skin.rarity.color)}">
        <div class="tradeup-price-row">
            <span class="tradeup-price-pill tradeup-price-low">…</span>
            <span class="tradeup-price-sep">–</span>
            <span class="tradeup-price-pill tradeup-price-high">…</span>
        </div>
        ${skin.image ? `<img class="skin-img" loading="lazy" src="${escapeHtml(skin.image)}" alt="${escapeHtml(skin.weapon)} | ${escapeHtml(skin.name)}">` : '<div class="skin-img-placeholder"></div>'}
        <div class="tradeup-meta-row">
            <span class="tradeup-collection-wrap" data-tooltip="${escapeHtml(collection)}">
                ${collectionImage ? `<img class="tradeup-collection-img" loading="lazy" src="${escapeHtml(collectionImage)}" alt="${escapeHtml(collection)}">` : '<span class="tradeup-collection-img tradeup-collection-img--empty"></span>'}
            </span>
            <div class="tradeup-wear-bar" data-tooltip="Float ${skin.minFloat} – ${skin.maxFloat}">
                <span class="tradeup-wear-marker" style="left: ${skin.minFloat * 100}%"></span>
                <span class="tradeup-wear-marker" style="left: ${skin.maxFloat * 100}%"></span>
            </div>
        </div>
        <div class="tradeup-name-col">
            <span class="skin-weapon">${escapeHtml(skin.weapon)}</span>
            <p class="skin-name">${escapeHtml(skin.name)}${stattrakSuffix}</p>
        </div>
    </button>`;
}

//purely decorative, represents how many slots need to be filled for a tradeup to work
function renderTradeupSlotPlaceholder() {
    return `
    <div class="skin-card tradeup-slot-placeholder">
        <div class="tradeup-price-row">
            <span class="tradeup-price-pill">&nbsp;</span>
        </div>
        <div class="skin-img-placeholder"></div>
        <div class="tradeup-meta-row">
            <span class="tradeup-collection-wrap">
                <span class="tradeup-collection-img tradeup-collection-img--empty"></span>
            </span>
            <div class="tradeup-wear-bar"></div>
        </div>
        <div class="tradeup-name-col">
            <span class="skin-weapon">&nbsp;</span>
            <p class="skin-name">&nbsp;</p>
        </div>
        <input class="tradeup-float-input" disabled>
        <div class="tradeup-card-actions">
            <span class="tradeup-card-btn"></span>
            <span class="tradeup-card-btn"></span>
            <span class="tradeup-card-btn"></span>
        </div>
        <div class="tradeup-slot-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v8M8 12h8" />
            </svg>
        </div>
    </div>`;
}

//the price on a skin that's been added. An empty data-usd means there isn't one, and none at all means it's loading
function showInputPrice(card, usd) {
    const pill = card.querySelector('.tradeup-price-pill');
    applyPrice(pill, usd);
    if (usd === null) pill.textContent = 'No price';
}

//priceData is what getPrices() gave for this skin before, which is null for a skin with no prices at all
function renderTradeupRight(weapon, name, skins, float = null, priceData = undefined) {
    const rightGrid = document.getElementById('tradeup-right');
    const { skin, collection, collectionImage } = skins.find(s => s.skin.weapon === weapon && s.skin.name === name);
    //0.035 isn't valid for every skin (some have a minFloat above it, or a maxFloat below it) - can't be a fixed
    //default parameter value since skin isn't resolved yet at that point. Falls back to this specific skin's own
    //minFloat + 0.02 instead, which is always a guaranteed-valid float for it
    if (float === null) float = formatFloat(skin.minFloat + 0.02);
    const stattrakSuffix = currentCategory() === 'StatTrak' ? ' <sup class="stattrak-badge">StatTrak™</sup>' : '';
    const cardHTML = `
        <div class="skin-card tradeup-card-right" data-weapon="${escapeHtml(skin.weapon)}" data-name="${escapeHtml(skin.name)}" data-rarity="${escapeHtml(skin.rarity.name)}" data-collection="${escapeHtml(collection)}" style="${rarityStyle(skin.rarity.color)}">
            <div class="tradeup-price-row">
                <span class="tradeup-price-pill">…</span>
            </div>
            ${skin.image ? `<img class="skin-img" loading="lazy" src="${escapeHtml(skin.image)}" alt="${escapeHtml(skin.weapon)} | ${escapeHtml(skin.name)}">` : '<div class="skin-img-placeholder"></div>'}
            <div class="tradeup-meta-row">
                <span class="tradeup-collection-wrap" data-tooltip="${escapeHtml(collection)}">
                    ${collectionImage ? `<img class="tradeup-collection-img" loading="lazy" src="${escapeHtml(collectionImage)}" alt="${escapeHtml(collection)}">` : '<span class="tradeup-collection-img tradeup-collection-img--empty"></span>'}
                </span>
                <div class="tradeup-wear-bar" data-tooltip="Float ${skin.minFloat} – ${skin.maxFloat}">
                    <span class="tradeup-wear-marker" style="left: ${skin.minFloat * 100}%"></span>
                    <span class="tradeup-wear-marker" style="left: ${skin.maxFloat * 100}%"></span>
                </div>
            </div>
            <div class="tradeup-name-col">
                <span class="skin-weapon">${escapeHtml(skin.weapon)}</span>
                <p class="skin-name">${escapeHtml(skin.name)}${stattrakSuffix}</p>
            </div>
            <input class="tradeup-float-input" type="number" min="0" max="1" step="0.001" value="${float}" aria-label="Float">
            <div class="tradeup-card-actions">
                <button class="tradeup-card-btn tradeup-edit-btn" type="button" aria-label="Change price">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-receipt-2"><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16l-3 -2l-2 2l-2 -2l-2 2l-2 -2l-3 2" /><path d="M14 8h-2.5a1.5 1.5 0 0 0 0 3h1a1.5 1.5 0 0 1 0 3h-2.5m2 0v1.5m0 -9v1.5" /></svg>
                </button>
                <button class="tradeup-card-btn tradeup-copy-btn" type="button" aria-label="Add another">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-copy">
                        <path stroke="none" d="M0 0h24v24H0z" fill="none" />
                        <path d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666" />
                        <path d="M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1" />
                    </svg>
                </button>
                <button class="tradeup-card-btn tradeup-delete-btn" type="button" aria-label="Remove">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-trash">
                        <path stroke="none" d="M0 0h24v24H0z" fill="none" />
                        <path d="M4 7l16 0" />
                        <path d="M10 11l0 6" />
                        <path d="M14 11l0 6" />
                        <path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" />
                        <path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" />
                    </svg>
                </button>
            </div>
        </div>`;

    const slot = rightGrid.querySelector('.tradeup-slot-placeholder');
    let cardEl;
    if (slot) {
        slot.insertAdjacentHTML('beforebegin', cardHTML);
        cardEl = slot.previousElementSibling;
        slot.remove();
    } else {
        rightGrid.insertAdjacentHTML('beforeend', cardHTML);
        cardEl = rightGrid.lastElementChild;
    }

    //tapes the already-found skin onto the card so renderSkinOutcomes() (runs on every keystroke/add/delete/copy) can
    //reuse it directly instead of re-running skins.find() across the whole catalog every time
    cardEl._skin = skin;
    rightGrid.scrollLeft = rightGrid.scrollWidth; //on a small screen these are one row that scrolls sideways
    const applyPrices = prices => {
        cardEl._prices = prices;
        const variant = currentCategory() === 'StatTrak' ? 'stattrak' : 'normal';
        showInputPrice(cardEl, cheapestPrice(prices, tierKeyForFloat(float), variant));
        const rightGridEl = document.getElementById('tradeup-right');
        const limit = skin.rarity.name === 'Covert' ? 5 : 10;
        if (rightGridEl.querySelectorAll('.tradeup-card-right').length === limit) updateOutcomes();
    };

    if (priceData !== undefined) {
        applyPrices(priceData);
    } else {
        getPrices(skin.defIndex, skin.paintIndex).then(applyPrices);
    }

    return cardEl;
}

//Category changed while cards already sit in the right panel - patches each one's name/price in place rather than
//re-adding them, reusing the prices each card already fetched (cardEl._prices) instead of re-fetching from cache.
function updateRightPanelForCategory() {
    const isStatTrak = currentCategory() === 'StatTrak';
    const variant = isStatTrak ? 'stattrak' : 'normal';
    document.querySelectorAll('#tradeup-right .tradeup-card-right').forEach(cardEl => {
        const skin = cardEl._skin;
        if (!skin) return;

        const nameEl = cardEl.querySelector('.skin-name');
        if (nameEl) nameEl.innerHTML = `${escapeHtml(skin.name)}${isStatTrak ? ' <sup class="stattrak-badge">StatTrak™</sup>' : ''}`; //innerHTML, not textContent - <sup> needs to render as an element, not literal text

        const float = parseFloat(cardEl.querySelector('.tradeup-float-input')?.value) || 0;
        showInputPrice(cardEl, cheapestPrice(cardEl._prices, tierKeyForFloat(float), variant));
    });
    updateOutcomes(); //cost (and everything derived from it) needs recalculating against the new prices
}

//one shared popup for the whole page rather than one per card - a fixed-position element nested inside a card
//stops being fixed to the viewport the moment that card gets a hover transform (transform on an ancestor creates
//a new containing block for fixed descendants), which is what made it jump around when hovering other cards
let activePriceCard = null;

function editPrice(card) {
    const popup = document.getElementById('tradeupPricePopup');
    if (!popup) return;
    if (popup.classList.contains('open') && activePriceCard === card) {
        popup.classList.remove('open');
        activePriceCard = null;
        return;
    }
    activePriceCard = card;
    popup.querySelector('.tradeup-price-popup-input').value = '';
    popup.classList.add('open');
}

async function updateOutcomes(collections, cases, skins) {
    if (!collections || !cases || !skins) {
        [collections, cases, skins] = await Promise.all([getCollections(), getCases(), getSkins()]);
    }

    const rightGrid = document.getElementById('tradeup-right');
    const cards = [...rightGrid.querySelectorAll('.tradeup-card-right')];
    if (cards.length !== (cards[0]?.dataset.rarity === 'Covert' ? 5 : 10)) return clearOutcomes();

    const inputs = cards.map(card => {
        const { usd } = card.querySelector('.tradeup-price-pill').dataset;
        const float = parseFloat(card.querySelector('.tradeup-float-input').value) || 0;
        return { name: nameWithWear(`${card.dataset.weapon} | ${card.dataset.name}`, float), usd };
    });
    if (inputs.some(({ usd }) => usd === undefined)) return clearOutcomes(); //still loading. Each price runs this again when it arrives
    const inputPrices = inputs.map(({ usd }) => (usd === '' ? null : parseFloat(usd)));

    const possibleOutcomes = await renderSkinOutcomes(collections, cases, skins, tradeupMoney(inputPrices, []).cost);

    let averageFloat = 0;
    if (possibleOutcomes.length) {
        const floatSum = possibleOutcomes.reduce((sum, skin) => sum + skin.outputFloat, 0);
        averageFloat = formatFloat(floatSum / possibleOutcomes.length);
    }

    document.getElementById('tradeup-outcomes').outerHTML = outcomesSummary({
        averageFloat,
        ...tradeupMoney(inputPrices, possibleOutcomes),
        unpricedInputs: inputs.filter(({ usd }) => usd === '').map(({ name }) => name),
        unpricedOutcomes: possibleOutcomes.filter(({ price }) => price === null)
            .map(({ name, phase, outputFloat }) => nameWithWear(phase ? `${name} | ${phase}` : name, outputFloat)),
    });
}

//there's nothing to say about a trade-up until it's full
const NO_OUTCOMES = '<div id="tradeup-outcomes" hidden></div>';

function clearOutcomes() {
    document.getElementById('tradeup-outcomes').outerHTML = NO_OUTCOMES;
    document.getElementById('tradeupPossibleOutcomes').innerHTML = '';
}

//says what to do next, above the skins picked so far
function progressText(added, needed) {
    if (!added) return 'Pick 10 skins of the same rarity from the list, or 5 Covert ones for a knife or gloves. Then you\'ll see everything you could get, the odds, and what you\'d make or lose.';
    if (added < needed) return `${added} of ${needed} added. Add ${needed - added} more to see the odds.`;
    return `All ${needed} added. Here's what you could get.`;
}

const MOST_NAMES = 5; //a knife trade-up can have dozens of results. The rest are marked on their own cards

function nameList(names) {
    const unique = [...new Set(names)];
    const more = unique.length - MOST_NAMES;
    return unique.slice(0, MOST_NAMES).map(escapeHtml).join(', ') + (more > 0 ? ` and ${more} more, marked on their cards` : '');
}

//The box of totals. cost and profit are null when a price they need is missing: they're left out, and it says which
//skins are the reason.
export function outcomesSummary({ averageFloat, cost, profit, unpricedInputs, unpricedOutcomes }) {
    const signClass = amount => (amount < 0 ? 'tradeup-outcome-value--negative' : 'tradeup-outcome-value--positive');
    const stat = (label, value, valueClass = '') => `
            <div class="tradeup-outcome-stat">
                <span class="tradeup-outcome-label">${label}</span>
                <span class="tradeup-outcome-value ${valueClass}">${value}</span>
            </div>`;
    return `
    <div class="tradeup-outcomes" id="tradeup-outcomes">
        <h2 class="tradeup-outcomes-title">Outcomes</h2>
        ${unpricedInputs.length ? `<p class="tradeup-unpriced"><strong>No price for skins you added:</strong> ${nameList(unpricedInputs)}. The cost and profit are hidden, because they would be wrong. To type in a price, press the $ button on the skin.</p>` : ''}
        ${unpricedOutcomes.length ? `<p class="tradeup-unpriced"><strong>No price for possible results:</strong> ${nameList(unpricedOutcomes)}. The profit is hidden, because it would be wrong.</p>` : ''}
        <div class="tradeup-outcomes-stats">
            ${stat('Avg Adjusted Float', averageFloat)}
            ${cost === null ? '' : stat('Cost', priceSpan(cost))}
            ${profit === null ? '' : `
            ${stat('Profit Chances', `${profit.chance}%`)}
            ${stat('Profitability', `${profit.profitability}%`, profit.profitability < 100 ? 'tradeup-outcome-value--negative' : 'tradeup-outcome-value--positive')}
            ${stat('Average Profit', priceSpan(profit.average), signClass(profit.average))}
            ${stat('Max Profit', priceSpan(profit.max), signClass(profit.max))}
            ${stat('Max Loss', priceSpan(profit.min), signClass(profit.min))}`}
        </div>
    </div>`;
}

//total is null when the cost isn't known, and then no card can say what it would make or lose
async function renderSkinOutcomes(collections, cases, skins, total) {
    const rightGrid = document.getElementById('tradeup-right');
    const gridRarity = rightGrid.querySelector('.tradeup-card-right')?.dataset.rarity;
    if (!gridRarity) {
        document.getElementById('tradeupPossibleOutcomes').innerHTML = ''; //nothing selected - clear any leftover preview from before
        return [];
    }

    const targetRank = RARITY_RANK[gridRarity] - 1; //one rank better than whatever's currently selected - the only rarity a real trade-up of these inputs could actually produce

    const collectionNames = new Set([...rightGrid.querySelectorAll('.tradeup-card-right')].map(c => c.dataset.collection));
    const skinOutcomeARR = [...collectionNames].flatMap(cN => {
        const colMatch = collections.find(c => c.name === cN);
        if (!colMatch) return []; //guards against a name that somehow doesn't match anything

        let goldARR = [];
        if (colMatch.crates.length > 0) {
            const linkedCaseIds = colMatch.crates.map(crate => crate.id);
            const matchedCase = cases.find(cs => linkedCaseIds.includes(cs.id));
            goldARR = matchedCase?.contains_rare ?? [];
        }

        const normalRanked = colMatch.contains.map(skin => ({ skin, rank: RARITY_RANK[skin.rarity.name], collection: colMatch.name, collectionImage: colMatch.image }));
        const goldRanked = goldARR.map(skin => ({ skin, rank: GOLD_RANK, collection: colMatch.name, collectionImage: colMatch.image }));

        return [...normalRanked, ...goldRanked];
    });

    const inputs = [...rightGrid.querySelectorAll('.tradeup-card-right')].map(card => ({
        float: parseFloat(card.querySelector('.tradeup-float-input').value) || 0,
        minFloat: card._skin.minFloat,
        maxFloat: card._skin.maxFloat,
    }));

    const rankFiltered = skinOutcomeARR.filter(entry => entry.rank === targetRank);

    const filteredOutcomes = rankFiltered.map(entry => {
        const [weapon, name] = entry.skin.name.replace(/^★\s*/, '').split('|').map(s => s.trim());
        //contains_rare entries for a phased finish (Doppler/Gamma Doppler) share the same `name` across all
        //phases, so phase is matched too to resolve each entry to its own correct skins.json row
        const fullSkin = skins.find(s => s.weapon === weapon && s.name === (name ?? null) && s.phase === (entry.skin.phase ?? null));
        const minFloat = fullSkin?.minFloat ?? 0;
        const maxFloat = fullSkin?.maxFloat ?? 1;
        const outputFloat = calculateOutcomeFloat(inputs, minFloat, maxFloat);
        return { ...entry.skin, minFloat, maxFloat, outputFloat, fullSkin, collection: entry.collection, collectionImage: entry.collectionImage };
    });


    const skinsProbability = await calculateOutcomeProbability(filteredOutcomes, collections, cases);

    //the picker already refuses to let a StatTrak contract include a Covert input whose collection's gold pool is
    //gloves (StatTrak gloves don't exist), so every outcome reachable here is safe to price with the same variant
    const isStatTrak = currentCategory() === 'StatTrak';
    const variant = isStatTrak ? 'stattrak' : 'normal';

    const pricedOutcomes = await Promise.all(skinsProbability.map(async ({ fullSkin, ...skin }) => {
        if (!fullSkin) return { ...skin, price: null, defIndex: null, paintIndex: null };
        const prices = await getPrices(fullSkin.defIndex, fullSkin.paintIndex);
        const price = cheapestPrice(prices, tierKeyForFloat(skin.outputFloat), variant);
        return { ...skin, price, defIndex: fullSkin.defIndex, paintIndex: fullSkin.paintIndex };
    }));

    //most expensive first - null (?? -Infinity) sinks unpriced cards to the bottom instead of NaN-ing the sort
    pricedOutcomes.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));

    const cardsHTML = pricedOutcomes.map(skin => {
        const outputFloat = formatFloat(skin.outputFloat);
        const profit = skin.price !== null && total !== null ? skin.price - total : null;
        const [weapon, name] = skin.name.split('|').map(n => n.trim());
        const cardClass = profit === null ? '' : profit > 0 ? 'tradeup-outcome-card--positive' : 'tradeup-outcome-card--negative';
        const tag = skin.defIndex != null ? 'a' : 'div'; //couldn't be matched to a real skin, so there's no page to go to
        const href = skin.defIndex != null ? `href="${skinLink(skin.defIndex, skin.paintIndex)}"` : '';
        return `
        <${tag} class="skin-card tradeup-outcome-card ${cardClass}" ${href}>
            <div class="tradeup-outcome-top">
                <span class="probability-per-skin">${formatProbability(skin.probability)}</span>
                ${profit !== null ? `<span class="profit-per-skin">${(profit > 0 ? '+' : '') + priceSpan(profit)}</span>` : ''}
            </div>
            ${skin.image ? `<img class="skin-img" loading="lazy" src="${escapeHtml(skin.image)}" alt="${escapeHtml(skin.name)}">` : '<div class="skin-img-placeholder"></div>'}
            <div class="tradeup-meta-row">
                <span class="tradeup-collection-wrap" data-tooltip="${escapeHtml(skin.collection)}">
                    ${skin.collectionImage ? `<img class="tradeup-collection-img" loading="lazy" src="${escapeHtml(skin.collectionImage)}" alt="${escapeHtml(skin.collection)}">` : '<span class="tradeup-collection-img tradeup-collection-img--empty"></span>'}
                </span>
                <div class="tradeup-wear-bar" data-tooltip="Float ${skin.minFloat} – ${skin.maxFloat}">
                    <span class="tradeup-wear-marker" style="left: ${skin.minFloat * 100}%"></span>
                    <span class="tradeup-wear-marker" style="left: ${skin.maxFloat * 100}%"></span>
                </div>
            </div>
            <div class="tradeup-name-col">
                <p class="tradeup-outcome-weapon">${escapeHtml(weapon)}</p>
                <p class="tradeup-outcome-skin">${escapeHtml(name)}  ${skin.phase ? `- ${escapeHtml(skin.phase)}` : ''}${isStatTrak ? ' <sup class="stattrak-badge">StatTrak™</sup>' : ''}</p>
            </div>
            <p class="tradeup-outcome-float">${tierKeyForFloat(outputFloat)} - ${outputFloat}</p>
            <p class="tradeup-outcome-price">${priceSpan(skin.price, 'No price yet')}</p>
        </${tag}>`;
    });

    document.getElementById('tradeupPossibleOutcomes').innerHTML = cardsHTML.join('');
    return pricedOutcomes;
}

//Maps the engine's theoretical distribution onto the actual outcome cards being rendered.
//
//The matching is done by exact string key, so the engine's phase names (PHASE_WEIGHTS' keys: 'Phase 1'...
//'Phase 4', 'Ruby', 'Sapphire', 'Black Pearl', 'Emerald') have to line up exactly with whatever the outcome
//objects carry. A mismatch renders N/A and logs - deliberately, because a silently wrong probability on a
//trade-up calculator is worse than no probability at all.
 
const DEBUG_PROBABILITY = false; //flip on to assert the whole distribution sums to 1 on every recompute
 
function calculateOutcomeProbability(outcomes, collections, cases) {
    const rightGrid = document.getElementById('tradeup-right');
    const cards = [...rightGrid.querySelectorAll('.tradeup-card-right')];

    if (cards.length === 0) return outcomes;

    const isGoldTier = cards[0].dataset.rarity === 'Covert';
    const expectedCount = isGoldTier ? GOLD_INPUT_COUNT : STANDARD_INPUT_COUNT;
    if (cards.length !== expectedCount) return outcomes;
 
    const resolvedInputs = cards.map(card => {
        const collection = card.dataset.collection;
        const colMatch = collections.find(c => c.name === collection);

        const caseIds = isGoldTier
            ? (colMatch?.crates ?? []).filter(crate => cases.some(cs => cs.id === crate.id)).map(crate => crate.id)
            : [];
        return { collection, caseIds };
    });

    let probabilityByKey;
    try {
        if (isGoldTier) {
            const groups = new Map();
            for (const input of resolvedInputs) {
                const caseId = input.caseIds[0];
                if (!groups.has(caseId)) {
                    const rawContainsRare = (cases.find(cs => cs.id === caseId)?.contains_rare ?? []).map(r => r.name);
                    groups.set(caseId, { count: 0, rawContainsRare });
                }
                groups.get(caseId).count++;
            }
            const theoretical = computeGoldOutcomes(groups, resolvedInputs.length);
 
            if (DEBUG_PROBABILITY) assertOutcomesSumToOne(theoretical);
            probabilityByKey = new Map();
            for (const o of theoretical) {
                probabilityByKey.set(goldKey(o.model, o.finish, o.phase), o.probability);
            }
        } else {
            const groupCounts = new Map();
            for (const input of resolvedInputs) groupCounts.set(input.collection, (groupCounts.get(input.collection) ?? 0) + 1);
            const outputNamesByCollection = new Map();
            for (const outcome of outcomes) {
                if (!outputNamesByCollection.has(outcome.collection)) outputNamesByCollection.set(outcome.collection, []);
                outputNamesByCollection.get(outcome.collection).push(outcome.name);
            }
            const theoretical = computeStandardOutcomes(groupCounts, outputNamesByCollection, resolvedInputs.length);
 
            if (DEBUG_PROBABILITY) assertOutcomesSumToOne(theoretical);
 
            probabilityByKey = new Map(theoretical.map(o => [`${o.collection}|${o.outputName}`, o.probability]));
        }
    } catch (err) {
        if (!(err instanceof TradeUpValidationError)) throw err;
        console.warn('Trade-up probability unavailable:', err.message);
        return outcomes;
    }
 
    return outcomes.map(outcome => {
        let key;
        if (isGoldTier) {
            const { model, finish } = parseRareItemName(outcome.name);
            key = goldKey(model, finish, outcome.phase ?? null);
        } else {
            key = `${outcome.collection}|${outcome.name}`;
        }
 
        const probability = probabilityByKey.get(key);
 
        if (probability === undefined) {
            console.warn(`No probability matched for "${outcome.name}" (phase: ${outcome.phase ?? 'none'}) - key "${key}".`);
        }
        return { ...outcome, probability };
    });
}

function goldKey(model, finish, phase) {
    return phase ? `${model}|${finish}|${phase}` : `${model}|${finish}`;
}
 
//Render-time formatting, kept separate from the data so the probability field stays numeric.
function formatProbability(probability) {
    return probability === undefined ? 'N/A' : `${(probability * 100).toFixed(2)}%`;
}

export function renderTradeup() {
    document.getElementById('app').innerHTML = ` 
        <div class="tradeup-layout">
            <div class="tradeup-head">
                <h1 class="tradeup-title">Trade-up Calculator</h1>
                ${PRICE_DATE}
            </div>
            <div class="tradeup-columns">
                <div class="tradeup-left">
                    <div class="tradeup-toolbar">
                        <div class="tf-field tf-field--search">
                            <label class="tf-label" for="tfSearch">Search:</label>
                            <input class="tf-input" id="tfSearch" type="text" placeholder="Enter skin name" autocomplete="off">
                        </div>
                        ${renderDropdownField('tfCollection', 'Collection', ['All Collections'], true)}
                        ${renderDropdownField('tfRarity', 'Rarity', ['All Rarities', 'Consumer Grade', 'Industrial Grade', 'Mil-Spec Grade', 'Restricted', 'Classified', 'Covert',])}
                        ${renderDropdownField('tfCategory', 'Category', ['Normal', 'StatTrak'])}
                        ${renderDropdownField('tfSort', 'Sort by', ['Cheapest', 'Most Expensive'])}
                    </div>
                    <div class="tradeup-grid" id="tradeupGrid">
                        <p class="explore-loading">Loading…</p>
                    </div>
                    <div id="tradeupSentinel"></div>
                </div>
                <div class="tradeup-divider"></div>
                <div class="tradeup-right-col">
                    <div class="tradeup-progress" id="tradeupProgressBar">
                        <div>
                            <h2 class="tradeup-progress-title">Your trade-up</h2>
                            <p class="tradeup-progress-text" id="tradeupProgress" aria-live="polite">${progressText(0)}</p>
                        </div>
                        <button class="btn" id="tradeupReset" type="button" hidden>Reset</button>
                    </div>
                    <div class="tradeup-right" id="tradeup-right"></div>
                    ${NO_OUTCOMES}
                    <div class="tradeup-possible-outcomes" id="tradeupPossibleOutcomes"></div>
                </div>
            </div>
            <div class="tradeup-price-popup" id="tradeupPricePopup">
                <div class="tradeup-price-popup-box">
                    <button class="tradeup-price-popup-close" type="button" aria-label="Close">×</button>
                    <label class="tf-label">Custom Price:</label>
                    <input class="tradeup-price-popup-input" id="tradeupPricePopupInput" type="number" min="0" step="0.01" placeholder="Enter price">
                    <button class="btn tradeup-price-popup-update" type="button">Update</button>
                </div>
            </div>
        </div>
    `;
    //kicks the price cache off in the background but deliberately isn't awaited - every card fills its own
    //price in once its getPrices() call resolves, so making the grid wait on the whole price table first
    //just delayed the cards appearing for no benefit
    getPrices();
    showPriceDate();

    return Promise.all([getSkins(), getCollections(), getCases()]).then(([skins, collections, cases]) => {
        const tradeUpData = collections.filter(c => c.name !== 'Limited Edition Item').map(c => {
            const linkedCaseIds = c.crates.map(crate => crate.id);
            const matchedCase = cases.find(cs => linkedCaseIds.includes(cs.id));
            const hasGold = !!matchedCase; 
            const goldIsGloves = hasGold && skins.find(s => s.weapon === parseRareItemName(matchedCase.contains_rare[0]?.name ?? '').model)?.category === 'Gloves';
            const parsed = c.contains.map(item => {
                const [weapon, skin] = item.name.split('|').map(s => s.trim());
                return { weapon, skin };
            });
            const matchedSkins = parsed.map(({ weapon, skin }) =>
                skins.find(n => n.name === skin && n.weapon === weapon)
            ).filter(Boolean);

            const ranksPresent = new Set(matchedSkins.map(s => RARITY_RANK[s.rarity.name]).filter(r => r !== undefined));
            if (hasGold) ranksPresent.add(GOLD_RANK);

            //only keep skins that can actually trade up: the next rank up needs to exist somewhere in this same collection
            const tradeupable = matchedSkins.filter(s => ranksPresent.has(RARITY_RANK[s.rarity.name] - 1));

            return { collection: c.name, collectionImage: c.image, hasGold, goldIsGloves, tradeupable };
        });

        const grid = document.getElementById('tradeupGrid');
        const sentinel = document.getElementById('tradeupSentinel');
        if (!grid) return;
        
        const allSkins = tradeUpData.flatMap(({ collection, collectionImage, goldIsGloves, tradeupable }) =>
            tradeupable.map(skin => ({ skin, collection, collectionImage, goldIsGloves })));
        if (!allSkins.length) {
            grid.innerHTML = '<p class="explore-empty">No tradeupable skins found.</p>';
            return;
        }

        grid.innerHTML = '';
        let rendered = 0;
        let currentPool = allSkins; //whatever's currently being paginated through - swapped to a filtered subset by applyFilters
        //===================RENDERING ONLY 50 SKINS AT A TIME TO REDUCE LAG ============================
        function renderNextBatch() {
            const next = currentPool.slice(rendered, rendered + BATCH_SIZE);
            const previousLength = grid.children.length;
            grid.insertAdjacentHTML('beforeend', next.map(({ skin, collection, collectionImage }) => renderTradeupCard(skin, collection, collectionImage)).join(''));
            rendered += next.length;
            if (rendered >= currentPool.length) observer.disconnect();

            //cards render instantly with "…" placeholders above; prices get patched in per-card once each one's
            //own getPrices() call resolves, same as the right-panel cards do, rather than blocking the whole batch
            //on every price in it before anything shows up
            const newCardEls = [...grid.children].slice(previousLength);
            const variant = currentCategory() === 'StatTrak' ? 'stattrak' : 'normal';
            newCardEls.forEach((cardEl, i) => {
                const { skin } = next[i];
                getPrices(skin.defIndex, skin.paintIndex).then(prices => {
                    const { low, high } = priceRangeFor(skin, prices, variant);
                    applyPrice(cardEl.querySelector('.tradeup-price-low'), low);
                    applyPrice(cardEl.querySelector('.tradeup-price-high'), high);
                    if (low === null) cardEl.querySelector('.tradeup-price-low').textContent = 'No price yet';
                    cardEl.querySelector('.tradeup-price-row').classList.toggle('tradeup-price-row--single', low === high);
                });
            });
        }

        //beside each other the columns scroll on their own, and on a small screen the whole page does
        const column = grid.closest('.tradeup-left');
        const pageScrolls = getComputedStyle(column).overflowY === 'visible';
        const observer = new IntersectionObserver(entries => {
            if (!entries[0].isIntersecting) return;
            renderNextBatch();
            //only a change is reported, so look again in case one batch wasn't enough to fill the screen
            observer.unobserve(sentinel);
            if (rendered < currentPool.length) observer.observe(sentinel);
        }, {
            root: pageScrolls ? null : column,
            rootMargin: '300px'
        });

        renderNextBatch();
        if (sentinel) observer.observe(sentinel);

        const rightGrid = document.getElementById('tradeup-right');
        const rarityField = document.getElementById('tfRarity');
        const categoryField = document.getElementById('tfCategory');
        rightGrid.innerHTML = Array(10).fill(renderTradeupSlotPlaceholder()).join('');

        //once any skin sits in the right panel, the whole contract is locked to that skin's rarity - a real trade-up
        //can't mix rarities. Reading the lock straight off rightGrid's own contents (rather than a separate tracked
        //variable) means it can never drift out of sync with what's actually selected.
        function setRarity(value) {
            const list = rarityField.querySelector('.custom-select-list');
            const val = rarityField.querySelector('.tf-select-val');
            list.querySelectorAll('.custom-select-opt').forEach(o => o.classList.toggle('active', o.dataset.value === value));
            val.textContent = value;
            applyFilters();
        }

        //same idea as setRarity, but for Category - no filtering side effect of its own, callers trigger that separately
        function setCategory(value) {
            const list = categoryField.querySelector('.custom-select-list');
            const val = categoryField.querySelector('.tf-select-val');
            list.querySelectorAll('.custom-select-opt').forEach(o => o.classList.toggle('active', o.dataset.value === value));
            val.textContent = value;
        }

        function syncRarityLock() {
            const lockedCard = rightGrid.querySelector('.tradeup-card-right');
            rarityField.classList.toggle('tf-field--locked', !!lockedCard);
            //Category is locked alongside Rarity, same condition (at least one input already picked) - switching
            //StatTrak/Normal mid-contract would change what every already-placed input's price actually means
            categoryField?.classList.toggle('tf-field--locked', !!lockedCard);
            setRarity(lockedCard ? lockedCard.dataset.rarity : 'All Rarities');
        }

        function syncSlotCount() {
            const rarity = rarityField.querySelector('.custom-select-opt.active')?.dataset.value;
            const target = rarity === 'Covert' ? 5 : 10;
            const realCount = rightGrid.querySelectorAll('.tradeup-card-right').length;
            const placeholders = [...rightGrid.querySelectorAll('.tradeup-slot-placeholder')];
            const desired = target - realCount;

            if (placeholders.length > desired) {
                placeholders.slice(desired).forEach(p => p.remove());
            } else if (placeholders.length < desired) {
                rightGrid.insertAdjacentHTML('beforeend', Array(desired - placeholders.length).fill(renderTradeupSlotPlaceholder()).join(''));
            }

            document.getElementById('tradeupProgress').textContent = progressText(realCount, target);
            document.getElementById('tradeupReset').hidden = realCount === 0;
            document.getElementById('tradeupProgressBar').classList.toggle('tradeup-progress--started', realCount > 0);
        }

        //restores whatever was picked before navigating away to a skin's detail page (see saveTradeupState) -
        //category has to be set before the cards are re-added since renderTradeupRight prices each one against
        //whatever currentCategory() returns at the time
        if (savedTradeupState) {
            const { category, cards } = savedTradeupState;
            savedTradeupState = null;
            setCategory(category);
            cards.forEach(({ weapon, name, float }) => renderTradeupRight(weapon, name, allSkins, float));
            syncRarityLock();
            syncSlotCount();
            const rarity = rarityField.querySelector('.custom-select-opt.active')?.dataset.value;
            const limit = rarity === 'Covert' ? 5 : 10;
            if (rightGrid.querySelectorAll('.tradeup-card-right').length === limit) updateOutcomes(collections, cases, skins);
        }

        //===================CLICK LISTENERS============================
        grid.addEventListener('click', e => {
            const card = e.target.closest('.tradeup-card');
            if (!card) return;
            const rarity = card.dataset.rarity;
            const limit = rarity === 'Covert' ? 5 : 10;
            const cardNum = rightGrid.querySelectorAll('.tradeup-card-right').length;
            if (cardNum < limit) {
                //no updateOutcomes() check here even though this card might complete the grid - the price hasn't
                //loaded yet at this point (renderTradeupRight inserts synchronously, getPrices() resolves later),
                //so applyPrices()'s own check above already covers this once real price data is actually in
                renderTradeupRight(card.dataset.weapon, card.dataset.name, allSkins)
                if (cardNum === 0) syncRarityLock();
                syncSlotCount();
                //on a small screen the results are above the list, so go to them once there are some
                if (cardNum + 1 === limit && pageScrolls) {
                    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    rightGrid.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
                }
            }
        })

        document.getElementById('tradeupPossibleOutcomes')?.addEventListener('click', e => {
            //so everything is still here after looking at the skin and coming back
            if (e.target.closest('a.tradeup-outcome-card') && isPlainClick(e)) saveTradeupState();
        });

        const pricePopup = document.getElementById('tradeupPricePopup');
        pricePopup?.addEventListener('click', e => {
            //click landed directly on the backdrop (not bubbled up from the box inside) - same as clicking
            //outside any other modal
            if (e.target === pricePopup) {
                pricePopup.classList.remove('open');
                activePriceCard = null;
                return;
            }

            if (e.target.closest('.tradeup-price-popup-close')) {
                pricePopup.classList.remove('open');
                activePriceCard = null;
                return;
            }

            if (e.target.closest('.tradeup-price-popup-update') && activePriceCard) {
                const priceInput = document.getElementById('tradeupPricePopupInput');
                //typed against whatever currency is currently displayed, so it's converted back to usd for storage -
                //everything else in this file works in usd internally and only converts at render time
                const typed = parseFloat(priceInput.value);
                if (typed >= 0) showInputPrice(activePriceCard, toUsd(typed)); //an empty box leaves the price as it was
                pricePopup.classList.remove('open');
                const limit = activePriceCard.dataset.rarity === 'Covert' ? 5 : 10;
                const cardNum = rightGrid.querySelectorAll('.tradeup-card-right').length;
                if (cardNum === limit) updateOutcomes(collections, cases, skins);
                activePriceCard = null;
            }
        });

        document.getElementById('tradeupReset')?.addEventListener('click', () => {
            savedTradeupState = null;
            rightGrid.innerHTML = Array(10).fill(renderTradeupSlotPlaceholder()).join('');
            syncRarityLock();
            syncSlotCount();
            clearOutcomes();
        });

        rightGrid.addEventListener('click', e => {
            const deleteBtn = e.target.closest('.tradeup-delete-btn');
            const copyBtn = e.target.closest('.tradeup-copy-btn')
            const editBtn = e.target.closest('.tradeup-edit-btn');
            if (editBtn) {
                const card = editBtn.closest('.tradeup-card-right');
                editPrice(card);
                const limit = card.dataset.rarity === 'Covert' ? 5 : 10;
                const cardNum = rightGrid.querySelectorAll('.tradeup-card-right').length;
                if (cardNum === limit) updateOutcomes(collections, cases, skins);
            }

            if (deleteBtn) {
                deleteBtn.closest('.tradeup-card-right').remove();
                const cardNum = rightGrid.querySelectorAll('.tradeup-card-right').length;
                if (cardNum === 0) {
                    rarityField.classList.toggle('tf-field--locked');
                    categoryField?.classList.toggle('tf-field--locked');
                }
                syncSlotCount();
                //the deleted card is already gone by this point, so its own data-rarity can't be read anymore -
                //the rarity dropdown's own active value is used instead
                const rarity = rarityField.querySelector('.custom-select-opt.active')?.dataset.value;
                const limit = rarity === 'Covert' ? 5 : 10;
                if (cardNum === limit) {
                    updateOutcomes(collections, cases, skins);
                } else {
                    //no longer full - reset back to blank instead of leaving the last full-panel result on screen
                    clearOutcomes();
                }
            }
            if (copyBtn) {
                const card = e.target.closest('.tradeup-card-right');
                const rarity = card.dataset.rarity;
                const limit = rarity === 'Covert' ? 5 : 10;
                const cardFloat = parseFloat(card.querySelector('.tradeup-float-input').value) || 0;
                const cardNum = rightGrid.querySelectorAll('.tradeup-card-right').length;
                if (cardNum < limit) {
                    const newCard = renderTradeupRight(card.dataset.weapon, card.dataset.name, allSkins, cardFloat, card._prices);
                    //copies whatever price is actually showing on the source card, including a manual override
                    //from the price popup - not just its float, since renderTradeupRight would otherwise
                    //recompute the price fresh from the price grid and lose that override
                    const sourcePill = card.querySelector('.tradeup-price-pill');
                    const sourceUsd = sourcePill.dataset.usd ? parseFloat(sourcePill.dataset.usd) : null;
                    if (sourceUsd !== null) showInputPrice(newCard, sourceUsd);
                    syncSlotCount();
                }
                if (cardNum === 0) syncRarityLock();
                if (cardNum === limit) updateOutcomes(collections, cases, skins);
            }
        })

        rightGrid.addEventListener('input', e => {
            const floatInput = e.target.closest('.tradeup-float-input');
            if (floatInput) {
                const card = floatInput.closest('.tradeup-card-right');
                const variant = currentCategory() === 'StatTrak' ? 'stattrak' : 'normal';
                showInputPrice(card, cheapestPrice(card._prices, tierKeyForFloat(parseFloat(floatInput.value) || 0), variant));
                const limit = card.dataset.rarity === 'Covert' ? 5 : 10;
                const cardNum = rightGrid.querySelectorAll('.tradeup-card-right').length;
                if (cardNum === limit) updateOutcomes(collections, cases, skins);
            }
        })

        //shared by the search box, rarity dropdown, and collection dropdown, so all three combine instead of each one
        //overriding the others - reads whatever's currently in every control, filters allSkins by all of them together
        function applyFilters() {
            const query = document.querySelector('.tf-input')?.value.trim().toLowerCase() || '';
            const rarity = document.querySelector('#tfRarity .custom-select-opt.active')?.dataset.value || 'All Rarities';
            const selectedCollection = document.querySelector('#tfCollection .custom-select-opt.active')?.dataset.value || 'All Collections';
            //StatTrak excludes skins with no StatTrak version at all (skin.stattrak === false), and separately excludes
            //any Covert ("red") skin whose collection's gold pool is gloves - gloves can never be StatTrak in the real
            //game, so a StatTrak trade-up into one isn't actually possible even though the input skin itself might
            //otherwise support StatTrak. Normal/Souvenir add no extra filtering of their own here.
            const category = currentCategory();

            observer.disconnect(); //about to reset pagination from scratch against whatever pool applies below

            currentPool = (!query && rarity === 'All Rarities' && selectedCollection === 'All Collections' && category !== 'StatTrak')
                ? allSkins
                : allSkins.filter(({ skin, collection, goldIsGloves }) => {
                    const matchesQuery = !query || `${skin.weapon} ${skin.name}`.toLowerCase().includes(query);
                    const matchesRarity = rarity === 'All Rarities' || skin.rarity.name === rarity;
                    const matchesCollection = selectedCollection === 'All Collections' || collection === selectedCollection;
                    const matchesCategory = category !== 'StatTrak' || (skin.stattrak && !(skin.rarity.name === 'Covert' && goldIsGloves));
                    return matchesQuery && matchesRarity && matchesCollection && matchesCategory;
                });

            grid.innerHTML = currentPool.length ? '' : '<p class="explore-empty">No matches found.</p>';
            rendered = 0;
            if (currentPool.length) {
                renderNextBatch();
                if (sentinel) observer.observe(sentinel);
            }
        }

        //fill the Collection dropdown with every collection that actually has at least one tradeupable skin - no point
        //listing a collection you'd just pick and immediately see "No matches found" for
        const collectionList = document.querySelector('#tfCollection .custom-select-list');
        if (collectionList) {
            const collectionNames = tradeUpData
                .filter(t => t.tradeupable.length > 0)
                .map(t => t.collection)
                .sort((a, b) => a.localeCompare(b));
            collectionList.innerHTML = ['All Collections', ...collectionNames]
                .map((name, i) => `<button class="custom-select-opt${i === 0 ? ' active' : ''}" data-value="${escapeHtml(name)}" type="button">${escapeHtml(name)}</button>`)
                .join('');
        }

        //reorders whatever's currently rendered in the grid, reading each card's low price straight off its own
        //pill text (same approach as `total`/`profitChance` elsewhere in this file) rather than re-fetching or
        //re-rendering anything - cards paginated in later just get appended unsorted at the end as usual, this
        //isn't a persistent sort applied to the whole underlying pool
        function sortVisibleCards(sortBy) {
            const priced = [...grid.querySelectorAll('.tradeup-card')].map(card => {
                const low = parseFloat(card.querySelector('.tradeup-price-low')?.dataset.usd);
                return { card, price: Number.isNaN(low) ? null : low }; //still-loading ("…") or genuinely unpriced ("N/A") both parse to null here
            });
            priced.sort((a, b) => {
                if (a.price === null && b.price === null) return 0;
                if (a.price === null) return 1; //no price always sinks to the bottom, regardless of direction
                if (b.price === null) return -1;
                return sortBy === 'Most Expensive' ? b.price - a.price : a.price - b.price;
            });
            priced.forEach(({ card }) => grid.appendChild(card)); //appendChild on an existing node moves it - this reorders in place, no re-render
        }

        document.querySelector('.tf-input')?.addEventListener('input', applyFilters);
        wireDropdown(document.getElementById('tfRarity'), applyFilters);
        wireDropdown(document.getElementById('tfCollection'), applyFilters, true);
        wireDropdown(document.getElementById('tfSort'), sortVisibleCards);
        //re-renders the left grid (so newly-rendered cards pick up the new category via currentCategory()) and
        //patches the already-placed right-panel cards in place, rather than re-adding them
        wireDropdown(document.getElementById('tfCategory'), () => {
            applyFilters();
            updateRightPanelForCategory();
        });

    }).catch(() => {
        const grid = document.getElementById('tradeupGrid');
        if (grid) grid.innerHTML = `<p class="explore-empty">Failed to load skins.</p>`;
    });
}