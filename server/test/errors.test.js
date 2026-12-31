//When something breaks, visitors get a short message. The details only go in the server's log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './start-server.js';
import { returnPath } from './fake-steam.js';

const FAILURES = [
    ['/api/item-prices/%', 400, 'an address that can\'t be decoded'],
    [returnPath('http://localhost:3001', { signedAt: new Date(0) }), 500, 'a reply from Steam that is too old'],
    ['/api/prices', 500, 'a database that is down'],
];

for (const NODE_ENV of ['', 'development', 'production']) {
    test(`errors give nothing away (NODE_ENV "${NODE_ENV}")`, async t => {
        const server = await startServer(t, { NODE_ENV, STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up' });
        for (const [path, status, what] of FAILURES) {
            const response = await server.get(path, { redirect: 'manual' });
            const body = await response.text();
            assert.equal(response.status, status, what);
            assert.match(response.headers.get('content-type'), /json/, what);
            assert.deepEqual(Object.keys(JSON.parse(body)), ['error'], what);
            assert.ok(body.length < 100, body);
            assert.doesNotMatch(body, /\/|\\|node_modules|\bat |Error:/, what);
        }
        assert.match(server.log(), /\/auth\/steam\/return failed:.*\n\s+at .*node_modules/); //the full error is still logged
        assert.doesNotMatch(server.log(), /openid\.mode/); //but not the query, which holds the sign-in details
    });
}
