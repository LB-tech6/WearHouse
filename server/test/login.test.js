//Signing in with Steam, from the button to the name in the header and back out again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';

const FAKE_STEAM = new URL('./fake-steam.js', import.meta.url).href;
const { returnPath, STEAM_ID } = await import(FAKE_STEAM);

for (const [name, baseUrl, headers] of [
    ['over plain http', 'http://localhost:3001', {}],
    //what the Cloudflare Tunnel adds to each request
    ['behind the https tunnel', 'https://wearhouse.example', { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '203.0.113.7' }],
]) {
    test(`signing in and out ${name}`, { skip }, async t => {
        const db = await setUpDatabase(t);
        const server = await startServer(t, {
            DATABASE_URL: databaseUrl, BASE_URL: baseUrl,
            STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up', NODE_OPTIONS: `--import=${FAKE_STEAM}`,
        });
        const get = (path, cookie = '') => server.get(path, { redirect: 'manual', headers: { ...headers, Cookie: cookie } });

        assert.equal(await (await get('/api/me')).json(), null);

        const toSteam = await get('/auth/steam');
        assert.equal(toSteam.status, 302);
        assert.match(toSteam.headers.get('location'), /^https:\/\/steamcommunity\.com\/openid\/login\?/);

        const forged = await get(returnPath(baseUrl, { signature: 'forged' }));
        assert.equal(forged.headers.get('set-cookie'), null);
        assert.notEqual(forged.headers.get('location'), '/');

        const back = await get(returnPath(baseUrl));
        assert.equal(back.headers.get('location'), '/', server.log());
        const setCookie = back.headers.get('set-cookie');
        assert.match(setCookie, /HttpOnly/);
        assert.match(setCookie, /SameSite=Lax/);
        assert.equal(/Secure/.test(setCookie), baseUrl.startsWith('https'));

        const cookie = setCookie.split(';')[0];
        const me = await (await get('/api/me', cookie)).json();
        assert.equal(me.steam_id, STEAM_ID);
        assert.equal(me.display_name, 'Fake Steam User');
        assert.equal((await db.query('SELECT count(*)::int AS n FROM session')).rows[0].n, 1);

        const out = await server.get('/auth/logout', { method: 'POST', headers: { ...headers, Cookie: cookie } });
        assert.deepEqual(await out.json(), { ok: true });
        assert.equal(await (await get('/api/me', cookie)).json(), null);
    });
}
