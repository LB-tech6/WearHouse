//Security headers, on every kind of response, and the https-only ones only when the site is on https.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer } from './start-server.js';

function policy(response) {
    const header = response.headers.get('content-security-policy') ?? '';
    return Object.fromEntries(header.split(';').filter(Boolean).map(part => {
        const [name, ...sources] = part.trim().split(/\s+/);
        return [name, sources];
    }));
}

test('every response has the security headers and none says it is Express', async t => {
    const server = await startServer(t);
    for (const path of ['/', '/js/app.js', '/api/me', '/api/prices', '/nothing-here']) {
        const response = await server.get(path);
        assert.ok(response.headers.get('content-security-policy'), path);
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
        assert.equal(response.headers.get('x-powered-by'), null, path);
    }
});

test('scripts can only come from the site itself', async t => {
    const csp = policy(await (await startServer(t)).get('/'));
    assert.deepEqual(csp['script-src'], ["'self'"]);
    assert.deepEqual(csp['script-src-attr'], ["'none'"]);
    assert.deepEqual(csp['object-src'], ["'none'"]);
});

test('every image and video in the catalog is allowed', async t => {
    const csp = policy(await (await startServer(t)).get('/'));
    const allowed = (address, sources = []) => {
        const { origin, hostname } = new URL(address);
        return sources.some(source => source === origin || (source.startsWith('https://*.') && hostname.endsWith(source.slice('https://*'.length))));
    };
    const blocked = new Set();
    const check = value => {
        if (!value || typeof value !== 'object') return;
        for (const [key, inner] of Object.entries(value)) {
            if (['image', 'logo', 'thumbnail'].includes(key) && inner && !allowed(inner, csp['img-src'])) blocked.add(new URL(inner).origin);
            if (key === 'video' && inner && !allowed(inner, csp['media-src'])) blocked.add(new URL(inner).origin);
            check(inner);
        }
    };
    const data = new URL('../../data/', import.meta.url);
    for (const file of fs.readdirSync(data)) check(JSON.parse(fs.readFileSync(new URL(file, data), 'utf-8')));
    assert.deepEqual([...blocked], []);
    assert.ok(allowed('https://avatars.steamstatic.com/x.jpg', csp['img-src'])); //Steam profile pictures
});

for (const [baseUrl, https] of [['', false], ['http://192.168.1.20:3001', false], ['https://wearhouse.example', true]]) {
    test(`BASE_URL "${baseUrl}" ${https ? 'insists on' : 'does not mention'} https`, async t => {
        const response = await (await startServer(t, { BASE_URL: baseUrl })).get('/');
        assert.ok(response.headers.get('content-security-policy'));
        assert.equal(response.headers.has('strict-transport-security'), https);
        assert.equal('upgrade-insecure-requests' in policy(response), https);
    });
}
