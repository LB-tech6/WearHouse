//The menu shows which page you're on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';

openFakePage(() => []);
const lit = new Set();
const buttons = ['home', 'tradeup', 'explore'].map(route => ({
    dataset: { route },
    addEventListener() {},
    setAttribute() {},
    classList: { toggle: (name, on) => (on ? lit.add(route) : lit.delete(route)) },
}));
document.querySelectorAll = selector => (selector.startsWith('.nav-btn') ? buttons : []);
const { initRouter } = await import('../../js/router.js');

for (const [hash, expected] of [['', 'home'], ['#/', 'home'], ['#/home', 'home'], ['#/no-such-page', 'home'], ['#/explore/AK-47', 'explore']]) {
    test(`"${hash}" lights up ${expected}`, () => {
        window.location.hash = hash;
        initRouter();
        assert.deepEqual([...lit], [expected]);
    });
}
