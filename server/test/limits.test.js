//Rate limits per visitor, and which responses may be cached.
import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';

//what a request looks like coming out of the tunnel: from this machine, with the visitor's address in a header
const from = address => ({ headers: { 'X-Forwarded-For': address }, redirect: 'manual' });

async function requestsUntilBlocked(server, path, most, address) {
    for (let count = 1; count <= most; count++) {
        const response = await server.get(path, from(typeof address === 'function' ? address(count) : address));
        await response.arrayBuffer();
        if (response.status === 429) return count;
    }
    return null;
}

//with no STEAM_API_KEY, because that is when 'trust proxy' used to be left unset
test('one busy visitor is stopped and everyone else carries on', async t => {
    const server = await startServer(t);
    const blockedAt = await requestsUntilBlocked(server, '/api/me', 1000, '203.0.113.1');
    assert.ok(blockedAt > 200, `blocked after ${blockedAt}, fast browsing must never get there`);

    assert.equal((await server.get('/api/me', from('203.0.113.1'))).status, 429);
    assert.equal((await server.get('/api/me', from('203.0.113.2'))).status, 200);
    assert.equal((await server.get('/', from('203.0.113.1'))).status, 200); //the pages themselves aren't limited
});

test('making up a new address for every request does not get round the limit', async t => {
    const server = await startServer(t);
    //Cloudflare adds the real address to the end of whatever the visitor sent
    const blockedAt = await requestsUntilBlocked(server, '/api/me', 1000, count => `198.51.100.${count % 250}, 203.0.113.9`);
    assert.ok(blockedAt, 'never blocked');
});

test('/auth has its own, lower limit that several sign-ins in a row stay under', async t => {
    const server = await startServer(t);
    const blockedAt = await requestsUntilBlocked(server, '/auth/anything', 200, '203.0.113.1');
    assert.ok(blockedAt > 30, `blocked after ${blockedAt}`);
    assert.equal((await server.get('/api/me', from('203.0.113.1'))).status, 200);
});

test('prices can be cached, and are not sent again if they have not changed', { skip }, async t => {
    await setUpDatabase(t, { fakeData: true });
    const server = await startServer(t, { DATABASE_URL: databaseUrl });
    for (const path of ['/api/prices', '/api/prices/7-282', '/api/item-prices', '/api/item-prices/469', '/api/price-date']) {
        const response = await server.get(path);
        assert.equal(response.status, 200, path);
        assert.match(response.headers.get('cache-control') ?? '', /^public, max-age=[1-9]\d*$/, path);

        const again = await server.get(path, { headers: { 'If-None-Match': response.headers.get('etag'), 'Cache-Control': 'max-age=0' } });
        assert.equal(again.status, 304, path);
        assert.equal(await again.text(), '', path);
    }
});

test('logins and errors are never cached', async t => {
    const steam = { STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up' };
    for (const settings of [{}, steam]) {
        const server = await startServer(t, settings);
        //the last two fail, because this server has no database
        for (const path of ['/api/me', '/auth/steam/return', '/auth/nothing', '/api/prices', '/api/item-prices/469']) {
            const response = await server.get(path, { redirect: 'manual' });
            assert.equal(response.headers.get('cache-control'), 'no-store', path);
        }
    }
});
