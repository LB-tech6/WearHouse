//The site and its API share one address, so no other website needs to read our responses from a visitor's browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './start-server.js';

for (const BASE_URL of ['', 'https://wearhouse.example']) {
    test(`other websites get no permission to read the API (BASE_URL "${BASE_URL}")`, async t => {
        const server = await startServer(t, { BASE_URL });
        const headers = { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' };
        for (const [path, method] of [['/api/me', 'GET'], ['/api/prices', 'GET'], ['/api/me', 'OPTIONS'], ['/auth/logout', 'OPTIONS']]) {
            const response = await server.get(path, { method, headers });
            assert.equal(response.headers.get('access-control-allow-origin'), null, `${method} ${path}`);
            assert.equal(response.headers.get('access-control-allow-credentials'), null, `${method} ${path}`);
        }
    });
}
