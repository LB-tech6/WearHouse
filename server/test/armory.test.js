//The Armory page: the model goes to its owner and nobody else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';

const FAKE_STEAM = new URL('./fake-steam.js', import.meta.url).href;
const { returnPath, STEAM_ID } = await import(FAKE_STEAM);
const PAGE = '<!doctype html><title>The private model</title>';
const SOMEONE_ELSE = '76561190000000001';

function savePage(t) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'armory-'));
    t.after(() => fs.rmSync(folder, { recursive: true }));
    const file = path.join(folder, 'index.html');
    fs.writeFileSync(file, PAGE);
    return file;
}

//Starts the server, signs in as STEAM_ID and returns what they get at /armory, or at another address
async function visitSignedIn(t, settings, address = '/armory') {
    await setUpDatabase(t);
    const baseUrl = 'http://localhost:3001';
    const server = await startServer(t, {
        DATABASE_URL: databaseUrl, BASE_URL: baseUrl, STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up',
        NODE_OPTIONS: `--import=${FAKE_STEAM}`, ...settings,
    });
    const back = await server.get(returnPath(baseUrl), { redirect: 'manual' });
    const cookie = back.headers.get('set-cookie').split(';')[0];
    return server.get(address, { redirect: 'manual', headers: { Cookie: cookie } });
}

async function assertSentToDescription(response) {
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/#/armory');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await response.text(), /private model/);
}

for (const [who, settings] of [
    ['with login off', {}],
    ['with login off and an owner set', { OWNER_STEAM_ID: STEAM_ID }],
    ['signed out', { OWNER_STEAM_ID: STEAM_ID, STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up' }],
    ['signed out and no owner set', { STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up' }],
]) {
    test(`${who}, /armory sends you to the description`, async t => {
        const server = await startServer(t, { ...settings, ARMORY_DASHBOARD: savePage(t) });
        await assertSentToDescription(await server.get('/armory', { redirect: 'manual' }));
    });
}

test('the owner gets the model', { skip }, async t => {
    const response = await visitSignedIn(t, { OWNER_STEAM_ID: STEAM_ID, ARMORY_DASHBOARD: savePage(t) });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), PAGE);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const policy = response.headers.get('content-security-policy');
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /script-src 'unsafe-inline' https:\/\/cdn\.jsdelivr\.net/);
});

for (const [who, OWNER_STEAM_ID] of [['someone else', SOMEONE_ELSE], ['anyone while no owner is set', '']]) {
    test(`${who} signed in is sent to the description`, { skip }, async t => {
        await assertSentToDescription(await visitSignedIn(t, { OWNER_STEAM_ID, ARMORY_DASHBOARD: savePage(t) }));
    });
}

for (const [what, file] of [['is not set', ''], ['points at nothing', '/no/such/page.html']]) {
    test(`ARMORY_DASHBOARD ${what}: the owner is told what to fix`, { skip }, async t => {
        const response = await visitSignedIn(t, { OWNER_STEAM_ID: STEAM_ID, ARMORY_DASHBOARD: file });
        assert.equal(response.status, 503);
        assert.match(await response.text(), /ARMORY_DASHBOARD/);
    });
}

for (const [who, OWNER_STEAM_ID, owner] of [['the owner', STEAM_ID, true], ['someone else', SOMEONE_ELSE, false], ['anyone while no owner is set', '', false]]) {
    test(`/api/me tells ${who} whether they are the owner`, { skip }, async t => {
        const me = await (await visitSignedIn(t, { OWNER_STEAM_ID }, '/api/me')).json();
        assert.equal(me.owner, owner);
    });
}

test('only the Armory page allows scripts written inside it', async t => {
    const response = await (await startServer(t)).get('/');
    assert.doesNotMatch(response.headers.get('content-security-policy').match(/script-src [^;]*/)[0], /unsafe-inline/);
});
