//A stand-in for the browser, just big enough for the files in js/ to render into. Nothing is parsed or
//drawn: it records every piece of HTML the page writes and every listener it adds, so a test can look at
//what would have reached a real innerHTML and can pretend to click things.
class FakeElement {
    constructor(page) {
        this.page = page;
        this.dataset = {};
        this.style = {};
        this.value = '';
        this.children = [];
        this.listeners = {};
        this.found = new Map();
        this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    }

    set innerHTML(html) { this.page.html.push(String(html)); }
    get innerHTML() { return ''; }
    set outerHTML(html) { this.page.html.push(String(html)); }
    insertAdjacentHTML(position, html) { this.page.html.push(String(html)); }

    addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
    fire(type, event = {}) { for (const listener of this.listeners[type] ?? []) listener(event); }

    querySelector(selector) {
        if (!this.found.has(selector)) this.found.set(selector, new FakeElement(this.page));
        return this.found.get(selector);
    }
    querySelectorAll() { return []; }
    closest() { return this; }
    get lastElementChild() { return new FakeElement(this.page); }
    get previousElementSibling() { return new FakeElement(this.page); }
    getBoundingClientRect() { return { top: 0 }; }
    setAttribute() {}
    removeAttribute() {}
    appendChild() {}
    remove() {}
    focus() {}
}

//respond(url) returns the JSON a request should get, or undefined for a 404.
//Call this before importing anything from js/, because some of those files use document as they load.
export function openFakePage(respond = () => undefined) {
    const page = { html: [], backs: 0 };
    const root = new FakeElement(page);
    const stored = new Map();

    globalThis.document = {
        getElementById: id => root.querySelector(`#${id}`),
        querySelector: selector => root.querySelector(selector),
        querySelectorAll: () => [],
        addEventListener() {},
        dispatchEvent() {},
    };
    globalThis.window = {
        location: { hash: '', href: '' },
        history: { back() { page.backs++; } },
        listeners: {},
        addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); },
        scrollY: 0,
        scrollTo() {},
    };
    globalThis.localStorage = {
        getItem: key => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, String(value)),
    };
    globalThis.scrollTo = () => {};
    globalThis.getComputedStyle = () => ({ overflowY: 'auto' });
    globalThis.requestAnimationFrame = callback => setTimeout(callback, 0);
    globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
    globalThis.fetch = async url => {
        const body = respond(String(url));
        return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body };
    };

    page.element = selector => root.querySelector(selector);
    //everything written since the last call, once any requests still in flight have finished
    page.takeHtml = async (waitMs = 20) => {
        await new Promise(resolve => setTimeout(resolve, waitMs));
        return page.html.splice(0).join('\n');
    };
    return page;
}
