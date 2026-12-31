import { getSkinMarkets } from '../api/prices.js';
import { getSkinByIndex } from '../api/skins.js';
import { getMarkets } from '../api/markets.js';
import { NO_PRICES, PRICES_FAILED, detailStats, foundIn, pricePanel } from '../components/item-details.js';
import { showPriceDate } from '../components/price-date.js';
import { showMarketList } from '../components/market-list.js';
import { NO_WEAR, WEAR_TIERS, wearTiersFor } from '../utils/wear-tiers.js';
import { priceSpan } from '../utils/currency.js';
import { escapeHtml, descriptionHtml } from '../utils/escape.js';
import { rarityStyle } from '../utils/rarity.js';
import { attachBackButton } from '../components/back-button.js';

const VARIANTS = { normal: 'Normal', stattrak: 'StatTrak™' };

const ALL_TIERS = [...WEAR_TIERS, NO_WEAR];

//every marketplace's price for one wear and version, or null if nobody has one
function pricesFor(grid, tier, variant) {
    const prices = grid[tier]?.[variant];
    return prices && Object.keys(prices).length ? prices : null;
}

const cheapest = prices => Math.min(...Object.values(prices).map(({ price }) => price));

//Draws the price panel for one version and wear, and again each time a button in it is pressed.
//It opens on the price the skin's card shows, which is the lowest Normal one, or StatTrak if there's no Normal.
//If the version that was picked has no price in the wanted wear, it shows that version's cheapest wear.
export function showSkinPrices(panel, skin, grid, markets, variant = 'normal', wantedTier = null) {
    const has = (tier, v) => pricesFor(grid, tier, v) !== null;
    const variants = Object.keys(VARIANTS).filter(v => ALL_TIERS.some(({ key }) => has(key, v)));
    if (!variants.length) {
        panel.innerHTML = NO_PRICES;
        return;
    }
    if (!variants.includes(variant)) variant = variants[0];
    const priceIn = tier => cheapest(pricesFor(grid, tier, variant));
    const tier = wantedTier && has(wantedTier, variant)
        ? wantedTier
        : ALL_TIERS.map(({ key }) => key).filter(key => has(key, variant)).reduce((best, key) => (priceIn(key) < priceIn(best) ? key : best));

    const reachable = wearTiersFor(skin);
    const tiers = ALL_TIERS.filter(t => reachable.includes(t) || variants.some(v => has(t.key, v)));
    const prices = pricesFor(grid, tier, variant);
    const count = Object.keys(prices).length;

    panel.innerHTML = `
        ${variants.length > 1 ? `
        <div class="variant-switch" role="group" aria-label="Version">
            ${variants.map(v => `<button class="variant-btn variant-btn--${v}" type="button" data-variant="${v}" aria-pressed="${v === variant}">${VARIANTS[v]}</button>`).join('')}
        </div>` : ''}
        <div class="wear-switch" role="group" aria-label="Wear">
            ${tiers.map(({ key, label }) => {
                const wearPrices = pricesFor(grid, key, variant);
                return `
                <button class="wear-btn" type="button" data-tier="${key}" aria-pressed="${key === tier}" ${wearPrices ? '' : 'disabled'}>
                    <span class="wear-btn-label">${label}</span>
                    <span class="wear-btn-price">${wearPrices ? priceSpan(cheapest(wearPrices)) : 'No price'}</span>
                </button>`;
            }).join('')}
        </div>
        <p class="price-note">${variant === 'stattrak' ? 'StatTrak™ ' : ''}${tiers.find(t => t.key === tier).label} on ${count} ${count === 1 ? 'marketplace' : 'marketplaces, cheapest first'}</p>
        <div class="skin-market-list"></div>`;
    showMarketList(panel.querySelector('.skin-market-list'), prices, markets);

    panel.querySelectorAll('.variant-btn, .wear-btn').forEach(button => button.addEventListener('click', () => {
        const { variant: newVariant, tier: newTier } = button.dataset;
        showSkinPrices(panel, skin, grid, markets, newVariant ?? variant, newTier ?? tier);
        //the button that was pressed has just been replaced by a new one, so keep the keyboard on it
        panel.querySelector(newVariant ? `[data-variant="${newVariant}"]` : `[data-tier="${newTier}"]`)?.focus({ preventScroll: true });
    }));
}

//Fetches this one skin's per-market prices after the page is already on screen. The bulk /api/prices only carries
//the cheapest number per wear, so the full list is a separate request made only when a skin's page opens.
async function fillSkinPrices(skin) {
    showPriceDate();
    let grid, markets;
    try {
        [grid, markets] = await Promise.all([getSkinMarkets(skin.defIndex, skin.paintIndex), getMarkets()]);
    } catch {
        const panel = document.getElementById('skinPrices');
        if (panel) panel.innerHTML = PRICES_FAILED;
        return;
    }
    const panel = document.getElementById('skinPrices');
    if (panel) showSkinPrices(panel, skin, grid ?? {}, markets); //otherwise went to another page while this was loading
}

//renders the page for one specific skin, routed to as "#/skin/<defIndex>-<paintIndex>" since that pair is the only unique id skins.json gives us
export function renderSkinDetail(param) {
    const app = document.getElementById('app');
    const [defIndex, paintIndex] = (param || '').split('-').map(Number);

    app.innerHTML = `
        <div class="skin-detail-page">
            <p class="explore-loading">Loading…</p>
        </div>
    `;
    attachBackButton(document.querySelector('.skin-detail-page'));

    //only the skin record is awaited before rendering - prices are a separate request that patches
    //itself in afterwards, so the page appears immediately instead of sitting on "Loading..."
    return getSkinByIndex(defIndex, paintIndex).then(s => {
        const container = document.querySelector('.skin-detail-page');
        if (!container) return;

        if (!s) {
            container.innerHTML = `
                <button class="explore-back">← Back</button>
                <p class="explore-empty">Skin not found.</p>`;
            return;
        }

        const csfloatLink = `https://csfloat.com/search?type=buy_now&def_index=${s.defIndex}&paint_index=${s.paintIndex}`
        const weaponName = escapeHtml(s.weapon);
        const name = escapeHtml(`${s.name ?? 'Vanilla'}${s.phase ? ` | ${s.phase}` : ''}`);
        container.innerHTML = `
            <button class="explore-back">← Back</button>
            <div class="skin-detail-layout">
                <div class="skin-detail-media">
                    <div class="skin-detail-art" style="${rarityStyle(s.rarity.color)}">
                        <span class="skin-rarity">${escapeHtml(s.rarity.name)}</span>
                        ${s.image ? `<img class="skin-detail-img" src="${escapeHtml(s.image)}" alt="${weaponName} | ${name}">` : '<div class="skin-img-placeholder"></div>'}
                    </div>
                </div>
                <div class="skin-detail-info">
                    <span class="skin-weapon">${s.category === "Knives" || s.category === "Gloves" ? `★ ${weaponName}` : weaponName}</span>
                    <h1 class="skin-detail-name">${name}</h1>

                    ${s.minFloat != null ? `
                    <div class="wear-bar" data-tooltip="Float range: ${s.minFloat} – ${s.maxFloat}">
                        <span class="wear-bar-marker" style="left: ${s.minFloat * 100}%"></span>
                        <span class="wear-bar-marker" style="left: ${s.maxFloat * 100}%"></span>
                    </div>` : ''}

                    ${pricePanel('skinPrices')}
                    <a class="btn csfloat-link" href="${csfloatLink}" target="_blank" rel="noopener">View on CSFloat</a>
                </div>
                <div class="skin-detail-about">
                    ${s.description ? `<p class="skin-detail-desc">${descriptionHtml(s.description)}</p>` : ''}
                    ${detailStats(s)}
                    ${foundIn(s)}
                </div>
                ${'' /* A price history graph would go here: anything after this point gets a full-width row under both
                        columns. showSkinPrices() knows the chosen wear and version, so it can draw the graph too. */}
            </div>
        `;

        fillSkinPrices(s);
    }).catch(() => {
        const container = document.querySelector('.skin-detail-page');
        if (container) container.innerHTML = `
            <button class="explore-back">← Back</button>
            <p class="explore-empty">Failed to load skin.</p>`;
    });
}
