import { getAgents, getCharms, getPatches, getMusicKits, getGraffiti, getPins } from '../api/collectibles.js';
import { getHighlights } from '../api/highlights.js';
import { ITEM_PRICES, detailStats, fillItemPrices, foundIn } from '../components/item-details.js';
import { escapeHtml, descriptionHtml } from '../utils/escape.js';
import { rarityStyle } from '../utils/rarity.js';
import { attachBackButton } from '../components/back-button.js';

//"de_mirage" -> "Mirage" - strips the mode prefix maps are stored with, for display only
function formatMapName(map) {
    return map.replace(/^[a-z]+_/, '').replace(/^./, c => c.toUpperCase());
}

function renderHighlightVideo(item) {
    if (!item.video) return '';
    return `
        <div class="highlight-video-wrap">
            <video class="highlight-video" src="${escapeHtml(item.video)}" poster="${escapeHtml(item.thumbnail ?? item.image)}" controls></video>
        </div>
    `;
}

//match context shown only for highlights - tournament/stage/map/player/teams, nothing else has these fields
function renderHighlightMeta(item) {
    return `
        <div class="highlight-meta">
            <div class="highlight-meta-item">
                <span class="highlight-meta-label">Tournament</span>
                <span class="highlight-meta-value">${escapeHtml(item.tournament_event)}</span>
            </div>
            <div class="highlight-meta-item">
                <span class="highlight-meta-label">Stage</span>
                <span class="highlight-meta-value">${escapeHtml(item.stage)}</span>
            </div>
            <div class="highlight-meta-item">
                <span class="highlight-meta-label">Map</span>
                <span class="highlight-meta-value">${escapeHtml(formatMapName(item.map))}</span>
            </div>
            <div class="highlight-meta-item">
                <span class="highlight-meta-label">Player</span>
                <span class="highlight-meta-value">${escapeHtml(item.tournament_player)}</span>
            </div>
            <div class="highlight-meta-item highlight-meta-item--wide">
                <span class="highlight-meta-label">Teams</span>
                <span class="highlight-meta-value">${escapeHtml(item.team0)}<span class="highlight-meta-vs">vs</span>${escapeHtml(item.team1)}</span>
            </div>
        </div>
    `;
}

//kept in sync by hand with explore.js's COLLECTIBLE_TYPES - same slugs, fetches, and csfloat query params
const COLLECTIBLE_TYPES = {
    agents: { fetch: getAgents, csfloatParam: 'def_index' },
    charms: { fetch: getCharms, csfloatParam: 'keychain_index' },
    patches: { fetch: getPatches, csfloatParam: 'sticker_index' },
    'music-kits': { fetch: getMusicKits, csfloatParam: 'music_kit_index' },
    graffiti: { fetch: getGraffiti, csfloatParam: null }, //CSFloat doesn't sell graffiti, so there's no link for this type
    pins: { fetch: getPins, csfloatParam: 'def_index' },
    highlights: { fetch: getHighlights, csfloatParam: null },
};

//renders the page for one specific collectible item, routed to as "#/collectible/<slug>/<id>"
export function renderCollectibleDetail(param) {
    const [slug, id] = (param || '').split('/');
    const app = document.getElementById('app');

    app.innerHTML = `
        <div class="skin-detail-page">
            <p class="explore-loading">Loading…</p>
        </div>
    `;
    attachBackButton(document.querySelector('.skin-detail-page'));

    const type = Object.hasOwn(COLLECTIBLE_TYPES, slug) ? COLLECTIBLE_TYPES[slug] : null;
    if (!type) {
        document.querySelector('.skin-detail-page').innerHTML = `
            <button class="explore-back">← Back</button>
            <p class="explore-empty">Unknown collectible type.</p>`;
        return;
    }

    //only the catalog record is awaited before rendering - the per-market prices are a separate
    //request that patches itself in afterwards, so the page appears immediately
    return type.fetch().then(items => {
        const container = document.querySelector('.skin-detail-page');
        if (!container) return;

        const item = items.find(i => i.id === id);

        if (!item) {
            container.innerHTML = `
                <button class="explore-back">← Back</button>
                <p class="explore-empty">Item not found.</p>`;
            return;
        }

        const csfloatLink = type.csfloatParam ? `https://csfloat.com/search?type=buy_now&${type.csfloatParam}=${item.defIndex ?? item.def_index}` : null;

        const isHighlight = slug === 'highlights'; //moments from matches, which nobody sets a price for

        container.innerHTML = `
            <button class="explore-back">← Back</button>
            <div class="skin-detail-layout">
                <div class="skin-detail-media">
                    <div class="skin-detail-art" style="${rarityStyle(item.rarity?.color)}">
                        ${item.rarity ? `<span class="skin-rarity">${escapeHtml(item.rarity.name)}</span>` : ''}
                        ${item.image ? `<img class="skin-detail-img" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">` : '<div class="skin-img-placeholder"></div>'}
                    </div>
                </div>
                <div class="skin-detail-info">
                    <h1 class="skin-detail-name">${escapeHtml(slug === 'agents' ? item.marketHashName : item.name)}</h1>
                    ${isHighlight ? renderHighlightMeta(item) : ITEM_PRICES}
                    ${csfloatLink ? `<a class="btn csfloat-link" href="${escapeHtml(csfloatLink)}" target="_blank" rel="noopener">View on CSFloat</a>` : ''}
                </div>
                <div class="skin-detail-about">
                    ${item.description ? `<p class="skin-detail-desc">${descriptionHtml(item.description)}</p>` : ''}
                    ${detailStats(item)}
                    ${foundIn(item)}
                </div>
            </div>
            ${isHighlight ? renderHighlightVideo(item) : ''}
        `;
        //volume has no HTML attribute equivalent - has to be set on the element itself once it exists
        const video = container.querySelector('video');
        if (video) video.volume = 0.1;

        if (!isHighlight) fillItemPrices(id);
    }).catch(() => {
        const container = document.querySelector('.skin-detail-page');
        if (container) container.innerHTML = `
            <button class="explore-back">← Back</button>
            <p class="explore-empty">Failed to load item.</p>`;
    });
}