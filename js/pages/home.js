import { renderSearchSection, initSearch } from '../components/search.js';
import { attachSkinCardNav, fillPrices, skinCard } from '../components/skin-card.js';
import { PRICE_DATE, showPriceDate } from '../components/price-date.js';
import { getMarkets } from '../api/markets.js';
import { getSkins } from '../api/skins.js';
import { escapeHtml } from '../utils/escape.js';
import { formatDate } from '../utils/format.js';

//The skins on the home page, in this order. Change them to whatever you like: write them as "Weapon | Skin",
//exactly as they appear on the site. Six fill one row on a computer.
export const FEATURED_SKINS = [
    'AK-47 | Redline',
    'AWP | Asiimov',
    'M4A4 | Howl',
    'Desert Eagle | Blaze',
    'USP-S | Kill Confirmed',
    'AWP | Dragon Lore',
];

const NEWEST_COLLECTIONS = 6;

export function featuredSkins(skins) {
    return FEATURED_SKINS.map(name => skins.find(s => `${s.weapon} | ${s.name}` === name)).filter(Boolean);
}

//The catalog has no list of collections with dates, but every skin has its collection and its own release date
export function newestCollections(skins, howMany = NEWEST_COLLECTIONS) {
    const collections = new Map();
    for (const { collection, releaseDate } of skins) {
        if (!collection || !releaseDate) continue;
        const found = collections.get(collection.name) ?? { ...collection, releaseDate, count: 0 };
        found.count++;
        if (releaseDate > found.releaseDate) found.releaseDate = releaseDate;
        collections.set(collection.name, found);
    }
    return [...collections.values()].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, howMany);
}

function collectionLink({ name, image, releaseDate, count }) {
    return `
    <a class="collection-link" href="#/explore/crate/${escapeHtml(encodeURIComponent(name))}">
        ${image ? `<img class="collection-link-img" src="${escapeHtml(image)}" alt="">` : ''}
        <span>
            <span class="collection-link-name">${escapeHtml(name)}</span>
            <span class="collection-link-info">${count} ${count === 1 ? 'skin' : 'skins'} · ${escapeHtml(formatDate(releaseDate))}</span>
        </span>
    </a>`;
}

export async function renderHome() {
    document.getElementById('app').innerHTML = `
        <main class="home">
            ${renderSearchSection()}
            <section class="home-section" id="featuredSkins">
                <div class="home-section-head">
                    <h2 class="home-section-title">Well-known skins</h2>
                    ${PRICE_DATE}
                </div>
                <div class="featured-grid"></div>
            </section>
            <section class="home-section" id="newestCollections">
                <h2 class="home-section-title">Newest collections</h2>
                <div class="collection-grid"></div>
            </section>
        </main>`;
    initSearch();
    showPriceDate();

    //the line under the title is already there without the number, so nothing moves or breaks if this fails
    getMarkets().then(markets => {
        const count = document.getElementById('marketCount');
        if (count) count.textContent = `${Object.keys(markets).length} `;
    }).catch(() => {});

    const skins = await getSkins().catch(() => null);
    const featured = document.querySelector('#featuredSkins .featured-grid');
    const newest = document.querySelector('#newestCollections .collection-grid');
    if (!featured || !newest) return; //went to another page while this was loading
    if (!skins) {
        featured.innerHTML = '<p class="explore-empty">The catalog didn\'t load. Please refresh the page.</p>';
        document.getElementById('newestCollections').remove();
        return;
    }
    featured.innerHTML = featuredSkins(skins).map(skinCard).join('');
    fillPrices(featured);
    attachSkinCardNav(featured);
    newest.innerHTML = newestCollections(skins).map(collectionLink).join('');
}
