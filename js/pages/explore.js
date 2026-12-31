import { getSkins, getSkinsByWeapon } from '../api/skins.js';
import { getWeapons } from '../api/weapons.js';
import { getStickerCapsules, getSouvenirPackages, getNonTournamentStickerCapsules, getCases, getCrateId } from '../api/crates.js';
import { getCollections } from '../api/collections.js';
import { getAgents, getCharms, getPatches, getMusicKits, getGraffiti, getPins, getStickers } from '../api/collectibles.js';
import { getHighlights } from '../api/highlights.js';
import { escapeHtml } from '../utils/escape.js';
import { rarityStyle } from '../utils/rarity.js';
import { PRICE_SLOT, attachSkinCardNav, fillPrices, itemCard, skinCard } from '../components/skin-card.js';
import { PRICE_DATE, showPriceDate } from '../components/price-date.js';
import { attachBackButton } from '../components/back-button.js';
import { renderNotFound } from './not-found.js';

//On a phone, longer lists than this start with this many and a "Show all" button. The rest is in explore.css.
const SHORT_LIST = 12;
const openedLists = new Set(); //so they're still open after going to a case and back

function renderCrateSection (items, title) {
    let goldItems = []
    const cards = items.map(i => {
        const name = escapeHtml(i.name);
        const img = escapeHtml(i.image);
        if (i.contains_rare) goldItems.push(...i.contains_rare); //collections don't have a contains_rare field at all
        const count = i.contains ? i.contains.length : 0;

        return `
        <button class="weapon-card" data-crate="${name}">
            ${img ? `<img class="weapon-card-img" loading="lazy" src="${img}" alt="${name}">` : '<div class="weapon-card-img weapon-card-img--empty"></div>'}
            <span class="weapon-card-name">${name}</span>
            <span class="weapon-card-count">${count} ${count === 1 ? 'item' : 'items'}</span>
        </button>`;
    }).join('');

    const long = items.length > SHORT_LIST && !openedLists.has(title);
    return `
    <section id="category-${slugify(title)}">
        <h2 class="weapon-category-title">${title}</h2>
        <div class="weapon-grid ${long ? 'weapon-grid--long' : ''}">${cards}</div>
        ${long ? `<button class="btn weapon-grid-more" type="button" data-list="${title}">Show all ${items.length}</button>` : ''}
    </section>`;
}

function slugify(title) {
    return title.toLowerCase().replace(/\s+/g, '-');
}

const nameMap = {
    "smgs": "SMGs"
};
const sideBarBtns = ["Cases", "Collections", "Sticker Capsules", "Souvenir Packages"]
const categoryOrder = ["knives", "gloves", "pistols", "smgs", "rifles", "heavy"];
let sortDescending = false; //toggled by the sort button on skin/crate-contents grids, rarest first by default

function explorePageSorting(skins, weaponData) {
    sortByRarity(skins); //so the first skin.find() hits for a weapon is the rarest one, not just whatever order the API returned

    const counts = {};
    skins.forEach(s => { counts[s.weapon] = (counts[s.weapon] ?? 0) + 1; });

    return categoryOrder.map(category => {
        const weapons = weaponData[category];

        const cards = weapons.map(w => {
            const weapon = escapeHtml(w.name);
            const count = counts[w.name] ?? 0;
            const img = escapeHtml(skins.find(s => s.weapon === w.name)?.image);

            return `
            <button class="weapon-card" data-weapon="${weapon}">
                ${img ? `<img class="weapon-card-img" loading="lazy" src="${img}" alt="${weapon}">` : '<div class="weapon-card-img weapon-card-img--empty"></div>'}
                <span class="weapon-card-name">${weapon}</span>
                <span class="weapon-card-count">${count} ${count === 1 ? 'skin' : 'skins'}</span>
            </button>`;
        }).join('');

        let weaponCat = nameMap[category] || category[0].toUpperCase() + category.slice(1);

        return `
        <section id="category-${category}">
            <h2 class="weapon-category-title">${weaponCat}</h2>
            <div class="weapon-grid">${cards}</div>
        </section>`;
    }).join('');
}

function renderCategorySidebar() {
    const weaponBtns = categoryOrder.map(category => {
        const label = nameMap[category] || category[0].toUpperCase() + category.slice(1);
        return `<button class="category-sidebar-btn" data-target="category-${category}">${label}</button>`;
    }).join('');

    const crateBtns = sideBarBtns.map(title => {
        return `<button class="category-sidebar-btn" data-target="category-${slugify(title)}">${title}</button>`;
    }).join('');

    return `
    <nav class="category-sidebar" aria-label="Categories">
        <p class="categoryTitle">Categories</p>
        <div class="sideBarSearch-wrap">
            <svg class="sideBarSearch-icon" viewBox="0 0 24 24" fill="none">
                <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.8"/>
                <path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
            <input class="sideBarSearch" type="text" placeholder="Search weapons, cases, collections..." autocomplete="off">
        </div>
        <div class="category-sidebar-list">
            ${weaponBtns}
            ${crateBtns}
            <button class="category-sidebar-btn" data-target="category-collectibles">Other</button>
        </div>
    </nav>`;
}
const rarityMaps = {
    "Contraband": 0,
    "Extraordinary": 1,
    "Covert": 2,
    "Classified": 3,
    "Restricted": 4,
    "Mil-Spec Grade": 5,
    "Industrial Grade": 6,
    "Consumer Grade": 7,
    //stickers use a separate rarity track (Base Grade -> Exotic)
    "Exotic": 8,
    "Remarkable": 9,
    "High Grade": 10,
    "Base Grade": 11,
    //agents use yet another separate track (Distinguished -> Master)
    "Master": 12,
    "Superior": 13,
    "Exceptional": 14,
    "Distinguished": 15,
};

export function renderSkinCard(skins, weapon) {

    sortByRarity(skins, sortDescending)

    if (skins.length === 0) {
        return `<p class="explore-empty">No skins available for ${escapeHtml(weapon)} yet.</p>`;
    }
    return skins.map(skinCard).join('');
}

//creates the card for an item inside a capsule/souvenir/case/collection (sticker or skin, both are just name + image here)
function renderCrateContentsCard(items, crateName, skins, stickers) {

    sortByRarity(items, sortDescending)

    if (!items || items.length === 0) {
        return `<p class="explore-empty">Nothing found for ${escapeHtml(crateName)}.</p>`;
    }
    return items.map(i => {
        const [weapon, skin = 'Vanilla'] = i.name.split('|').map(part => part.trim());
        const weaponName = weapon.replace('★ ', '');
        //every Doppler phase has the same name, and vanilla knives have none
        const match = skins.find(s => s.weapon === weaponName && (s.name ?? 'Vanilla') === skin && (!i.phase || s.phase === i.phase));
        const card = {
            name: `${skin}${i.phase ? ` | ${i.phase}` : ''}`,
            label: weapon,
            image: i.image,
            rarity: i.rarity,
        };
        if (match) {
            const { defIndex, paintIndex, minFloat, maxFloat } = match;
            return itemCard({ ...card, data: { def: defIndex, paint: paintIndex }, minFloat, maxFloat });
        }
        //sticker capsule contents aren't skins - i.id doesn't match stickers.json's id scheme, so look up by name instead
        const sticker = stickers?.find(s => s.name === i.name);
        return itemCard({ ...card, data: { 'sticker-id': sticker ? sticker.id : i.id }, hasPrice: !!sticker });
    }).join('');
}

//crateId is CS2Cap's item_id for this container, from data/crates.json via getCrateId(). The container's
//own price needs it - ByMykel's crates.json, where everything else on this card comes from, has no CS2Cap
//id at all. null for the ~39 old tournament capsules CS2Cap doesn't list, which have no price to show.
function renderCaseCard(crate, crateId) {
    const name = escapeHtml(crate.name);
    const img = escapeHtml(crate.image);
    const csfloatLink = crate.def_index != null ? `https://csfloat.com/search?type=buy_now&def_index=${crate.def_index}` : null; //collections have no def_index - CSFloat has nothing to link to
    const color = crate.rarity?.color ?? '#a855f7'; //collections have no rarity field at all (mixed rarities inside), so fall back to the app's accent color
    return `
        <div class="case-hero-card" ${crateId != null ? `data-id="${escapeHtml(crateId)}"` : ''} style="${rarityStyle(color)}">
            ${img ? `<img class="case-hero-img" src="${img}" alt="${name}">` : '<div class="skin-img-placeholder"></div>'}
            ${crateId != null ? `
            ${PRICE_SLOT}` : ''}
            ${csfloatLink ? `<a class="btn csfloat-link" href="${escapeHtml(csfloatLink)}" target="_blank" rel="noopener">View on CSFloat</a>` : ''}
        </div>`;
}


//rarityMaps ranks rarest as the lowest number, so ascending sort is rarest-first by default
function sortByRarity(items, descending = false) {
    return items.sort((a, b) => descending
        ? rarityMaps[b.rarity.name] - rarityMaps[a.rarity.name]
        : rarityMaps[a.rarity.name] - rarityMaps[b.rarity.name]);
}


function renderCollectibles(agents, charms, patches, musicKits, graffiti, pins, highlights) {
    const itemsBySlug = { agents, charms, patches, 'music-kits': musicKits, graffiti, pins, highlights };

    sortByRarity(agents)
    sortByRarity(charms)
    sortByRarity(patches)
    sortByRarity(musicKits)
    sortByRarity(graffiti)
    sortByRarity(pins)

    const cards = Object.entries(COLLECTIBLE_TYPES).map(([slug, { label }]) => {
        const items = itemsBySlug[slug];
        const firstImage = escapeHtml(items[0]?.image);
        return `
        <button class="weapon-card" data-collectible="${slug}">
            ${firstImage ? `<img class="weapon-card-img" loading="lazy" src="${firstImage}" alt="${label}">` : '<div class="weapon-card-img weapon-card-img--empty"></div>'}
            <span class="weapon-card-name">${label}</span>
            <span class="weapon-card-count">${items ? items.length : ''}</span>
        </button>`;
    }).join('');

    return `
    <section id="category-collectibles">
        <h2 class="weapon-category-title">Collectibles</h2>
        <div class="weapon-grid">${cards}</div>
    </section>`;
}

const COLLECTIBLE_TYPES = {
    agents: { label: 'Agents', fetch: getAgents },
    charms: { label: 'Charms', fetch: getCharms },
    patches: { label: 'Patches', fetch: getPatches },
    'music-kits': { label: 'Music Kits', fetch: getMusicKits },
    graffiti: { label: 'Graffiti', fetch: getGraffiti },
    pins: { label: 'Pins', fetch: getPins },
    highlights: { label: 'Highlights', fetch: getHighlights },
};

//shows every item of one collectible type, once you've clicked into it - same card look renderCrateContentsCard uses
function renderCollectibleItems(items, label) {
    if (!items || items.length === 0) {
        return `<p class="explore-empty">Nothing found for ${label}.</p>`;
    }

    const [slug] = Object.entries(COLLECTIBLE_TYPES).find(([, type]) => type.label === label);
    return items.map(item => itemCard({
        data: { slug, id: item.id },
        name: slug === 'agents' ? item.marketHashName : item.name,
        image: item.image,
        rarity: item.rarity,
        noPrices: slug === 'highlights', //moments from matches, which nobody sets a price for
    })).join('');
}

//Filters whichever card grid the current route is showing - a crate's contents, one weapon's skins, or one
//collectible type - as the user types. Each view renders its cards with a different function and stores the
//searchable name in a different field, so both are passed in:
//  render - takes the matching items, returns the grid's HTML
//  text   - takes one item, returns the string to match the query against
//  prefix - HTML pinned ahead of the unfiltered grid only (the crate view's Golds tile)
//
//Debounced rather than filtering per keystroke: every pass rebuilds the whole grid's innerHTML and re-runs
//fillPrices over the new cards, which is far too much work to repeat on each letter of a full case.
//180ms rather than the header search's 120ms for the same reason - that one only rebuilds a small dropdown.
//
//Only the cards are re-rendered. The input itself lives up in .explore-header, outside #skinGrid, so
//replacing the grid never blows away focus or the caret. The click handlers are delegated on grid too
//(attachSkinCardNav, and the golds card's), so they keep working on the new cards without re-attaching -
//re-attaching here would stack a duplicate listener on every keystroke.
function attachGridSearch(grid, items, { render, text, prefix = '' }) {
    const input = document.querySelector('.gridSearch');
    if (!input || !items) return;

    let debounceTimer;
    input.addEventListener('input', e => {
        const query = e.target.value.trim().toLowerCase();

        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            if (!query) {
                //prefix only belongs on the unfiltered view - the Golds tile is navigation, not one of the contents
                grid.innerHTML = prefix + render(items);
                fillPrices(grid);
                return;
            }

            //filter() copies, so the render functions' in-place sortByRarity can't reorder the original array
            const matches = items.filter(i => text(i).toLowerCase().includes(query));

            grid.innerHTML = matches.length
                ? render(matches)
                : '<p class="explore-empty">No matches found.</p>';
            fillPrices(grid);
        }, 180);
    });
}

export function renderExplorePage(weapon = null) {
    const app = document.getElementById('app');

    //a crate route looks like "crate/Halo Capsule" so we can tell it apart from a weapon route
    const isCrate = weapon && weapon.startsWith('crate/');
    const isGolds = isCrate && weapon.endsWith('/golds');
    const crateName = isCrate ? weapon.slice('crate/'.length).replace(/\/golds$/, '') : null;
    //a collectible route looks like "collectible/agents"
    const isCollectible = weapon && weapon.startsWith('collectible/');
    const collectibleSlug = isCollectible ? weapon.slice('collectible/'.length) : null;
    if (isCollectible && !Object.hasOwn(COLLECTIBLE_TYPES, collectibleSlug)) return renderNotFound();
    const collectibleLabel = isCollectible ? COLLECTIBLE_TYPES[collectibleSlug].label : null;
    const title = escapeHtml(isCollectible ? collectibleLabel : isCrate ? crateName : weapon); //comes straight from the URL

    const hasPrices = weapon && collectibleSlug !== 'highlights';

    app.innerHTML = `
        <div class="explore-layout ${weapon ? '' : 'explore-layout--categories'}">
            ${!weapon ? renderCategorySidebar() : ''}
            <div class="explore-main">
                <div class="explore-header">
                    ${weapon ? '<button class="explore-back">← Back</button>' : ''}
                    <div class="explore-hero-row">
                        ${isCrate && !isGolds ? `<div class="case-hero" id="caseHero"></div>` : ''}
                        <div class="explore-title-row">
                            <div>
                                <h1 class="explore-title">${weapon ? `${isCollectible ? title : isGolds ? `${title} Golds` : isCrate ? title : `${title} Skins`}` : 'Explore Skins'}</h1>
                                ${hasPrices ? PRICE_DATE : ''}
                            </div>
                            ${weapon ? `
                            <div class="explore-tools">
                                <div class="sideBarSearch-wrap grid-search-wrap">
                                    <svg class="sideBarSearch-icon" viewBox="0 0 24 24" fill="none">
                                        <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.8"/>
                                        <path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                                    </svg>
                                    <input class="sideBarSearch gridSearch" type="text" placeholder="${isCrate ? 'Search contents...' : isCollectible ? `Search ${collectibleLabel}...` : 'Search skins...'}" autocomplete="off">
                                </div>
                                ${!isCollectible ? `<button class="btn explore-sort-toggle" id="sortToggleBtn">${sortDescending ? 'Rarest last' : 'Rarest first'}</button>` : ''}
                            </div>` : ''}
                        </div>
                    </div>
                </div>
                <div class="${weapon ? 'skin-grid' : 'weapon-categories'}" id="skinGrid">
                    <p class="explore-loading">Loading…</p>
                </div>
            </div>
        </div>
    `;

    if (hasPrices) showPriceDate();
    attachBackButton(document.querySelector('.explore-layout'), () => {
        window.location.hash = isGolds ? '#/explore/crate/' + encodeURIComponent(crateName) : '#/explore';
    });

    if (!weapon) {
        document.querySelector('.category-sidebar')?.addEventListener('click', e => {
            const btn = e.target.closest('.category-sidebar-btn');
            if (!btn) return;
            const target = document.getElementById(btn.dataset.target);
            const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            target?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
        });
    }

    if (weapon && !isCollectible) {
        document.getElementById('sortToggleBtn')?.addEventListener('click', () => {
            sortDescending = !sortDescending;
            renderExplorePage(weapon);
        });
    }

    if (isCrate) {
        return Promise.all([getStickerCapsules(), getSouvenirPackages(), getCases(), getCollections(), getSkins(), getStickers()]).then(async ([capsules, souvenirs, cases, collections, skins, stickers]) => {
            const crate = [...capsules, ...souvenirs, ...cases, ...collections].find(c => c.name === crateName);
            const grid = document.getElementById('skinGrid');
            if (!grid) return;

            if (isGolds) {
                const golds = crate ? crate.contains_rare : [];
                grid.innerHTML = renderCrateContentsCard(golds, crateName, skins, stickers);
                fillPrices(grid);
                attachSkinCardNav(grid);
                attachGridSearch(grid, golds, {
                    render: list => renderCrateContentsCard(list, crateName, skins, stickers),
                    text: i => i.name,
                });
                return;
            }

            const goldCount = crate && crate.contains_rare ? crate.contains_rare.length : 0;
            const goldsPreview = crate && crate.contains_rare ? crate.contains_rare.slice(0, 24) : [];
            const goldsMosaic = goldsPreview.length
                ? `<div class="weapon-card-mosaic">${goldsPreview.map(g => `<img loading="lazy" src="${escapeHtml(g.image)}" alt="${escapeHtml(g.name)}">`).join('')}</div>`
                : '<div class="weapon-card-img weapon-card-img--empty"></div>';

            const goldsCard = goldCount === 0 ? '' : `
            <button class="weapon-card weapon-card--mosaic" data-golds="${escapeHtml(crateName)}" style="${rarityStyle('#ffd700')}">
                ${goldsMosaic}
                <span class="weapon-card-name">Golds</span>
                <span class="weapon-card-count">${goldCount} ${goldCount === 1 ? 'gold' : 'golds'}</span>
            </button>`;
            const hero = document.getElementById('caseHero');
            if (hero && crate) { hero.innerHTML = renderCaseCard(crate, await getCrateId(crateName)); fillPrices(hero); }
            const contents = crate ? crate.contains : [];
            grid.innerHTML = goldsCard + renderCrateContentsCard(contents, crateName, skins, stickers);
            fillPrices(grid);
            grid.addEventListener('click', e => {
                const card = e.target.closest('.weapon-card');
                if (card && card.dataset.golds) window.location.hash = '#/explore/crate/' + encodeURIComponent(crateName) + '/golds';
            });
            attachSkinCardNav(grid);
            attachGridSearch(grid, contents, {
                render: list => renderCrateContentsCard(list, crateName, skins, stickers),
                text: i => i.name,
                prefix: goldsCard,
            });
        }).catch(() => {
            const grid = document.getElementById('skinGrid');
            if (grid) grid.innerHTML = `<p class="explore-empty">Failed to load contents.</p>`;
        });
    } else if (isCollectible) {
        const type = COLLECTIBLE_TYPES[collectibleSlug];
        return type.fetch().then(async items => {
            const grid = document.getElementById('skinGrid');
            if (!grid) return;
            grid.innerHTML = renderCollectibleItems(items, type.label);
            fillPrices(grid);
            attachSkinCardNav(grid);
            attachGridSearch(grid, items, {
                render: list => renderCollectibleItems(list, type.label),
                //agents show marketHashName on the card and the rest show name, so match against whichever
                //this type actually has rather than searching text the card never displays
                text: i => i.marketHashName ?? i.name ?? '',
            });
        }).catch(() => {
            const grid = document.getElementById('skinGrid');
            if (grid) grid.innerHTML = `<p class="explore-empty">Failed to load ${collectibleLabel}.</p>`;
        });
    } else if (weapon) {
        return getSkinsByWeapon(weapon).then(async skins => {
            const grid = document.getElementById('skinGrid');
            if (!grid) return;
            grid.innerHTML = renderSkinCard(skins, weapon);
            fillPrices(grid);
            attachSkinCardNav(grid);
            attachGridSearch(grid, skins, {
                render: list => renderSkinCard(list, weapon),
                //the card shows weapon, skin name and phase as separate lines, so match across all three -
                //"doppler ruby" and "karambit fade" both find what you'd expect
                text: s => `${s.weapon ?? ''} ${s.name ?? ''} ${s.phase ?? ''}`,
            });
        }).catch(() => {
            const grid = document.getElementById('skinGrid');
            if (grid) grid.innerHTML = `<p class="explore-empty">Failed to load skins.</p>`;
        });
    } else {
        return Promise.all([getSkins(), getWeapons(), getStickerCapsules(), getSouvenirPackages(), getCases(), getCollections(), getAgents(), getCharms(), getPatches(), getMusicKits(), getGraffiti(), getPins(), getHighlights()]).then(([skins, weaponData, capsules, souvenirs, cases, collections, agents, charms, patches, musicKits, graffiti, pins, highlights]) => {
            const grid = document.getElementById('skinGrid');
            if (!grid) return;
            grid.innerHTML = explorePageSorting(skins, weaponData)
                + renderCrateSection(cases, 'Cases')
                + renderCrateSection(collections, 'Collections')
                + renderCrateSection(capsules, 'Sticker Capsules')
                + renderCrateSection(souvenirs, 'Souvenir Packages')
                + renderCollectibles(agents, charms, patches, musicKits, graffiti, pins, highlights);
            grid.addEventListener('click', e => {
                const more = e.target.closest('.weapon-grid-more');
                if (more) {
                    openedLists.add(more.dataset.list);
                    more.previousElementSibling.classList.remove('weapon-grid--long');
                    more.remove();
                    return;
                }
                const card = e.target.closest('.weapon-card');
                if (!card) return;
                if (card.dataset.crate) window.location.hash = '#/explore/crate/' + encodeURIComponent(card.dataset.crate);
                else if (card.dataset.collectible) window.location.hash = '#/explore/collectible/' + card.dataset.collectible;
                else if (card.dataset.weapon) window.location.hash = '#/explore/' + encodeURIComponent(card.dataset.weapon);
            });

            //flat list of every individual weapon/case/collection/capsule/souvenir, each tagged with the section it belongs
            //to on the default page - built once this data has loaded, used by the sidebar search to filter this same grid
            //while keeping matches grouped under their real section (Karambit stays under Knives, Fracture Case under Cases)
            const searchableItems = [
                ...categoryOrder.flatMap(category => (weaponData[category] || []).map(w => ({
                    kind: 'weapon',
                    name: w.name,
                    image: skins.find(s => s.weapon === w.name)?.image,
                    section: nameMap[category] || category[0].toUpperCase() + category.slice(1),
                }))),
                ...cases.map(c => ({ kind: 'crate', name: c.name, image: c.image, section: 'Cases' })),
                ...collections.map(c => ({ kind: 'crate', name: c.name, image: c.image, section: 'Collections' })),
                ...capsules.map(c => ({ kind: 'crate', name: c.name, image: c.image, section: 'Sticker Capsules' })),
                ...souvenirs.map(c => ({ kind: 'crate', name: c.name, image: c.image, section: 'Souvenir Packages' })),
            ];

            //same order the sections appear in on the default page
            const SECTION_ORDER = [
                ...categoryOrder.map(c => nameMap[c] || c[0].toUpperCase() + c.slice(1)),
                'Cases', 'Collections', 'Sticker Capsules', 'Souvenir Packages',
            ];

            const defaultGridHTML = grid.innerHTML; //snapshot of the full default grid, to restore once the search is cleared

            document.querySelector('.sideBarSearch')?.addEventListener('input', e => {
                const query = e.target.value.trim().toLowerCase();

                if (!query) {
                    grid.innerHTML = defaultGridHTML;
                    return;
                }

                const matches = searchableItems.filter(item => item.name.toLowerCase().includes(query));

                const sections = SECTION_ORDER
                    .map(section => ({ section, items: matches.filter(m => m.section === section) }))
                    .filter(({ items }) => items.length);

                grid.innerHTML = sections.length
                    ? sections.map(({ section, items }) => `
                        <section>
                            <h2 class="weapon-category-title">${section}</h2>
                            <div class="weapon-grid">${items.map(item => {
                                const name = escapeHtml(item.name);
                                return `
                                <button class="weapon-card" ${item.kind === 'weapon' ? `data-weapon="${name}"` : `data-crate="${name}"`}>
                                    ${item.image ? `<img class="weapon-card-img" loading="lazy" src="${escapeHtml(item.image)}" alt="${name}">` : '<div class="weapon-card-img weapon-card-img--empty"></div>'}
                                    <span class="weapon-card-name">${name}</span>
                                </button>`;
                            }).join('')}</div>
                        </section>`).join('')
                    : '<p class="explore-empty">No matches found.</p>';
            });
        }).catch(() => {
            const grid = document.getElementById('skinGrid');
            if (grid) grid.innerHTML = `<p class="explore-empty">Failed to load skins.</p>`;
        });
    }
}