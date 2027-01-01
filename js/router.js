import { renderHome }          from './pages/home.js';
import { renderInventory }     from './pages/inventory.js';
import { renderTradeup }       from './pages/tradeup.js';
import { renderExplorePage }   from './pages/explore.js';
import { renderSkinDetail }    from './pages/skin-detail.js';
import { renderStickerDetail } from './pages/sticker-detail.js';
import { renderCollectibleDetail } from './pages/collectible-detail.js';
import { renderArmory }        from './pages/armory.js';
import { renderNotFound }      from './pages/not-found.js';
import { isPlainClick }        from './utils/links.js';

const ROUTES = {
    '':               renderHome,
    '/':              renderHome,
    'home':           renderHome,
    'inventory':      renderInventory,
    'tradeup':        renderTradeup,
    'explore':        renderExplorePage,
    'skin':           renderSkinDetail,
    'sticker':        renderStickerDetail,
    'collectible':    renderCollectibleDetail,
    'armory':         renderArmory,
};

function getRoute() {
    const hash = window.location.hash.replace(/^#\/?/, '');
    return hash.split('/')[0];
}

function getRouteParam() {
    const parts = window.location.hash.replace(/^#\/?/, '').split('/');
    return parts.length > 1 ? decodeURIComponent(parts.slice(1).join('/')) : null;
}

function updateActiveNav(route) {
    document.querySelectorAll('.nav-btn[data-route]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.route === route);
        btn.setAttribute('aria-current', btn.dataset.route === route ? 'page' : 'false');
    });
}

window.addEventListener("scroll", () => {
  localStorage.setItem('scroll:' + window.location.hash, window.scrollY);
});

let forceTop = false; 

function navigate() {
    const route  = getRoute();
    const hash   = window.location.hash;
    //hasOwn, because plain ROUTES[route] also finds things every object has, like "constructor"
    let render = Object.hasOwn(ROUTES, route) ? ROUTES[route] : renderHome;
    let param  = null;
    //read now, because drawing the page makes it short for a moment, which scrolls to the top and saves that instead
    const saved = localStorage.getItem('scroll:' + hash);
    try {
        param = getRouteParam();
    } catch {
        render = renderNotFound; //decodeURIComponent throws on a broken link like "#/skin/%"
    }
    const result = render(param);
    updateActiveNav(render === renderHome ? 'home' : route); //the home page's address has no name in it

    const skipRestore = forceTop;
    forceTop = false; //reset immediately so it only applies to this one navigation

    //Promise.resolve on a non-promise (what the synchronous pages return) resolves immediately,
    //waits for real content on async pages (explore.js) without guessing at timing
    Promise.resolve(result).then(() => {
        if (skipRestore) { scrollTo(0, 0); return; }
        scrollTo(0, saved ? Number(saved) : 0);
    });
}

export function initRouter() {
    document.querySelectorAll('.nav-btn[data-route]').forEach(btn => {
        btn.addEventListener('click', e => {
            if (!isPlainClick(e)) return;
            //already on this page, so the address won't change and navigate() won't run
            if (btn.hash === (window.location.hash || '#/')) scrollTo(0, 0);
            else forceTop = true;
        });
    });

    window.addEventListener('hashchange', navigate);
    navigate();
}