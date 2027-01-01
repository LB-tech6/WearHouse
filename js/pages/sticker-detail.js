import { getStickers } from '../api/collectibles.js';
import { ITEM_PRICES, detailStats, fillItemPrices, foundIn } from '../components/item-details.js';
import { escapeHtml, descriptionHtml } from '../utils/escape.js';
import { rarityStyle } from '../utils/rarity.js';
import { attachBackButton } from '../components/back-button.js';

//renders the page for one specific sticker, routed to as "#/sticker/<id>" - id is stickers.json's own CS2Cap
//item id; explore.js resolves capsule-contents clicks to this same id via a name lookup before navigating here
export function renderStickerDetail(param) {
    const app = document.getElementById('app');

    app.innerHTML = `
        <div class="skin-detail-page">
            <p class="explore-loading">Loading…</p>
        </div>
    `;
    attachBackButton(document.querySelector('.skin-detail-page'));

    //only the catalog record is awaited before rendering - the per-market prices are a separate
    //request that patches itself in afterwards, so the page appears immediately
    return getStickers().then(stickers => {
        const container = document.querySelector('.skin-detail-page');
        if (!container) return;

        const s = stickers.find(item => item.id === param);

        if (!s) {
            container.innerHTML = `
                <button class="explore-back">← Back</button>
                <p class="explore-empty">Sticker not found.</p>`;
            return;
        }

        const csfloatLink = `https://csfloat.com/search?type=buy_now&sticker_index=${s.defIndex}`;

        container.innerHTML = `
            <button class="explore-back">← Back</button>
            <div class="skin-detail-layout">
                <div class="skin-detail-media">
                    <div class="skin-detail-art" style="${rarityStyle(s.rarity.color)}">
                        <span class="skin-rarity">${escapeHtml(s.rarity.name)}</span>
                        ${s.image ? `<img class="skin-detail-img" src="${escapeHtml(s.image)}" alt="${escapeHtml(s.name)}">` : '<div class="skin-img-placeholder"></div>'}
                    </div>
                </div>
                <div class="skin-detail-info">
                    <h1 class="skin-detail-name">${escapeHtml(s.name)}</h1>
                    ${ITEM_PRICES}
                    <a class="btn csfloat-link" href="${escapeHtml(csfloatLink)}" target="_blank" rel="noopener">View on CSFloat</a>
                </div>
                <div class="skin-detail-about">
                    ${s.description ? `<p class="skin-detail-desc">${descriptionHtml(s.description)}</p>` : ''}
                    ${detailStats(s)}
                    ${foundIn(s)}
                </div>
            </div>
        `;

        fillItemPrices(param);
    }).catch(() => {
        const container = document.querySelector('.skin-detail-page');
        if (container) container.innerHTML = `
            <button class="explore-back">← Back</button>
            <p class="explore-empty">Failed to load sticker.</p>`;
    });
}
