import { getWeapons } from '../api/weapons.js';
import { getCases, getStickerCapsules, getSouvenirPackages, getNonTournamentStickerCapsules } from '../api/crates.js'
import { getCollections } from '../api/collections.js';
import { getSkins } from '../api/skins.js'
import { getAgents, getCharms, getPatches, getMusicKits, getGraffiti, getPins, getStickers } from '../api/collectibles.js';
import { getHighlights } from '../api/highlights.js';
import { escapeHtml } from '../utils/escape.js';
import { collectibleLink, crateLink, skinLink, stickerLink, weaponLink } from '../utils/links.js';

const CATEGORIES = ['all', 'cases', 'collections', 'pistols', 'smgs', 'rifles', 'heavy', 'knives', 'gloves'];

const CHEVRON = `<svg class="cat-chevron" viewBox="0 0 24 24" fill="none">
    <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

async function populateDropdowns() {
    let weapons;
    let cases;
    let collections;

    try { weapons = await getWeapons(); } catch { return; }
    try { cases = await getCases(); } catch { return; }
    try { collections = await getCollections(); } catch { return; }

    const categoryData = { ...weapons, cases, collections };

    CATEGORIES.filter(c => c !== 'all').forEach(cat => {
        const el = document.getElementById(`drop-${cat}`);
        if (!el || !categoryData[cat]) return;
        el.innerHTML = categoryData[cat]
            .map(w => {
                const link = cat === 'cases' || cat === 'collections' ? crateLink : weaponLink;
                const href  = escapeHtml(link(typeof w === 'string' ? w : w.name));
                const name  = escapeHtml(typeof w === 'string' ? w : w.name);
                const image = typeof w === 'string' ? null : escapeHtml(w.image);
                return `<a class="cat-weapon" href="${href}">
                    ${image ? `<img class="cat-weapon-thumb" src="${image}" alt="">` : '<span class="cat-weapon-thumb cat-weapon-thumb--empty"></span>'}
                    ${name}
                </a>`;
            })
            .join('');
    });
}

export function renderSearchSection() {
    return `
        <div class="hero">
            <h1 class="hero-title">Search for any CS2 skin</h1>
            <p class="hero-line">Compare prices from <span id="marketCount"></span>marketplaces in one place, and check the odds before you trade up.</p>
            <div class="search-bar-wrap">
                <div class="search-wrap">
                    <svg class="search-icon" viewBox="0 0 24 24" fill="none">
                        <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.8"/>
                        <path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                    </svg>
                    <input class="search-input" type="text"
                        placeholder="e.g. AK-47 | Redline" aria-label="Search for any CS2 skin"
                        autocomplete="off" spellcheck="false"/>
                </div>
                <div class="search-results" id="searchResults"></div>
            </div>
            <div class="weapon-cats">
                <a class="cat-btn cat-btn--all" href="#/explore">All</a>
                ${['cases','collections','pistols','smgs','rifles','heavy','knives','gloves'].map(id => `
                    <div class="cat-item" data-cat="${id}">
                        <button class="cat-btn" type="button" aria-expanded="false">
                            ${id === 'smgs' ? 'SMGs' : id.charAt(0).toUpperCase() + id.slice(1)}
                            ${CHEVRON}
                        </button>
                        <div class="cat-dropdown">
                            <div class="cat-dropdown-inner" id="drop-${id}"></div>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

export function initSearch() {
    populateDropdowns();

    //precomputes a lowercased searchable string once per item so typing doesn't redo this work on every keystroke
    const withSearchable = (items) => items.map(item => ({
        ...item,
        //phase included so a Doppler/Gamma Doppler phase (e.g. "black pearl") is searchable
        searchable: (item.kind === 'skin' ? `${item.weapon} ${item.name ?? ''} ${item.phase ?? ''}`
            : item.slug === 'agents' ? item.marketHashName
            : item.name).toLowerCase()
    }));

    let combined = [];
    const setCombined = (kind, items) => {
        combined = [...combined.filter(i => i.kind !== kind), ...withSearchable(items)];
    };

    getSkins().then(data => setCombined('skin', data.map(s => ({ ...s, kind: 'skin' }))));
    getWeapons().then(data => setCombined('weapon', Object.values(data).flat().map(w => ({ ...w, kind: 'weapon' }))));

    Promise.all([getCases(), getCollections(), getStickerCapsules(), getSouvenirPackages(), getNonTournamentStickerCapsules()]).then(([cases, collections, capsules, souvenirs, nonTournamentCapsules]) => {
        setCombined('crate', [...cases, ...collections, ...capsules, ...souvenirs, ...nonTournamentCapsules].map(c => ({ ...c, kind: 'crate' })));
    });

    //slug here matches explore.js's COLLECTIBLE_TYPES keys, so clicking a result can route to that type's page the same way
    const COLLECTIBLE_FETCHERS = {
        agents: getAgents, charms: getCharms, patches: getPatches,
        'music-kits': getMusicKits, graffiti: getGraffiti, pins: getPins
    };
    Promise.all(Object.entries(COLLECTIBLE_FETCHERS).map(([slug, fetchType]) =>
        fetchType().then(data => data.map(item => ({ ...item, kind: 'collectible', slug })))
    )).then(results => setCombined('collectible', results.flat()));

    getStickers().then(data => setCombined('sticker', data.map(s => ({ ...s, kind: 'sticker' }))));
    getHighlights().then(data => setCombined('highlight', data.map(h => ({ ...h, kind: 'highlight'}))))

    const MAX_RESULTS = 40;
    let debounceTimer;
    document.querySelector('.search-input')?.addEventListener('input', (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => runSearch(e.target.value), 120);
    });

    function runSearch(rawQuery) {
        const query = rawQuery.toLowerCase();
        const queryWords = query.split(' ').filter(Boolean);

        const resultsEl = document.getElementById('searchResults');
        if (!resultsEl) return;

        if (!queryWords.length) {
            resultsEl.innerHTML = '';
            return;
        }

        const filtered = [];
        for (const item of combined) {
            if (queryWords.every(word => item.searchable.includes(word))) {
                filtered.push(item);
                if (filtered.length >= MAX_RESULTS) break; //cap so a broad query doesn't render hundreds of DOM nodes/images at once
            }
        }

        resultsEl.innerHTML = filtered.length ? filtered.map(f => {
            const href = f.kind === 'skin' ? skinLink(f.defIndex, f.paintIndex)
                : f.kind === 'crate' ? crateLink(f.name)
                : f.kind === 'collectible' ? collectibleLink(f.slug, f.id)
                : f.kind === 'highlight' ? collectibleLink('highlights', f.id)
                : f.kind === 'sticker' ? stickerLink(f.id)
                : weaponLink(f.name);
            const label = f.kind === 'skin' ? `${f.weapon}${f.name ? ` | ${f.name}` : ''}${f.phase ? ` | ${f.phase}` : ''}`
                : f.slug === 'agents' ? f.marketHashName
                : f.name;
            return `
            <a class="search-result" href="${escapeHtml(href)}">
                ${f.image ? `<img class="search-result-img" src="${escapeHtml(f.image)}" alt="">` : '<span class="search-result-img search-result-img--empty"></span>'}
                <span class="search-result-name">${escapeHtml(label)}</span>
            </a>`;
        }).join('') : '<p class="explore-empty">No results found.</p>';
    }

    document.addEventListener('click', e => {
        if (e.target.closest('.search-bar-wrap')) return; //click was inside the search bar or its results, leave it open
        const resultsEl = document.getElementById('searchResults');
        if (resultsEl) resultsEl.innerHTML = '';
    });

    //The menus open when the mouse is over them. This is for keyboards and touch screens, where nothing hovers.
    const cats = document.querySelector('.weapon-cats');
    const openOnly = item => cats.querySelectorAll('.cat-item').forEach(other => {
        const open = other === item && !other.classList.contains('open');
        other.classList.toggle('open', open);
        other.querySelector('.cat-btn').setAttribute('aria-expanded', open);
    });
    cats?.addEventListener('click', e => {
        const button = e.target.closest('button.cat-btn');
        if (button) openOnly(button.closest('.cat-item'));
    });
    document.addEventListener('click', e => {
        if (cats && !e.target.closest('.cat-item')) openOnly(null);
    });
    cats?.querySelectorAll('.cat-item').forEach(item => item.addEventListener('pointerleave', e => {
        if (e.pointerType === 'mouse') openOnly(null); //or a clicked menu would stay open behind the next one
    }));
    cats?.addEventListener('focusout', e => {
        if (!e.relatedTarget?.closest('.cat-item.open')) openOnly(null); //tabbed out of the menu
    });
    cats?.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        e.target.closest('.cat-item')?.querySelector('.cat-btn').focus();
        openOnly(null);
    });
}
