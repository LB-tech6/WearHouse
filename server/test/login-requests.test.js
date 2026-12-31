//Signing in makes the server send requests to Steam. Nobody may point those somewhere else, such as at another
//device on the same network. Each attack here aims at a small server on this computer, which must never hear from us.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { startServer } from './start-server.js';

const FAKE_STEAM = new URL('./fake-steam.js', import.meta.url).href;
const { returnPath, STEAM_ID } = await import(FAKE_STEAM);

const SITE = 'http://localhost:3001';
const RETURN = '/auth/steam/return';
const PERSON = `https://steamcommunity.com/openid/id/${STEAM_ID}`;

async function setUp(t) {
    const requests = [];
    const target = http.createServer((req, res) => { requests.push(`${req.method} ${req.url}`); res.end(); }).listen(0, '127.0.0.1');
    await once(target, 'listening');
    t.after(() => { target.close(); target.closeAllConnections(); });
    const server = await startServer(t, {
        BASE_URL: SITE, STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up', NODE_OPTIONS: `--import=${FAKE_STEAM}`,
    });
    return { server, requests, address: `127.0.0.1:${target.address().port}` };
}

//what Steam would send, with some values swapped. An array sends the value more than once, null leaves it out
function reply(changes = {}, path = RETURN) {
    const query = new URLSearchParams(returnPath(SITE).split('?')[1]);
    for (const [name, value] of Object.entries(changes)) {
        query.delete(name);
        for (const one of [value ?? []].flat()) query.append(name, one);
    }
    return `${path}?${query}`;
}

async function assertRefused(server, path, what) {
    const response = await server.get(path, { redirect: 'manual' });
    assert.equal(response.headers.get('location'), '/?login=failed', what);
    assert.equal(response.headers.get('set-cookie'), null, what);
}

test('a made-up login reply can\'t send the server anywhere', async t => {
    const { server, requests, address } = await setUp(t);
    const evil = `http://${address}/person`;
    const everything = { 'openid.op_endpoint': `http://${address}/login`, 'openid.claimed_id': evil, 'openid.identity': evil };
    const attacks = {
        'every address swapped': reply(everything),
        'only the person swapped': reply({ 'openid.claimed_id': evil, 'openid.identity': evil }),
        'only claimed_id swapped': reply({ 'openid.claimed_id': evil }),
        'the real value first, then another': reply({ 'openid.claimed_id': [PERSON, evil] }),
        'another value first, then the real one': reply({ 'openid.claimed_id': [evil, PERSON] }),
        'Steam as the username part of an address': reply({ 'openid.claimed_id': `http://steamcommunity.com@${address}/openid/id/${STEAM_ID}` }),
        'the older OpenID version': reply({ ...everything, 'openid.ns': null }),
        'an address to sign in with, instead of a reply': `${RETURN}?openid_identifier=${encodeURIComponent(evil)}`,
        'the same, next to an empty reply': reply({ 'openid.mode': '', openid_identifier: evil }),
    };
    for (const [what, path] of Object.entries(attacks)) {
        const response = await server.get(path, { redirect: 'manual' });
        await response.arrayBuffer();
        assert.deepEqual(requests, [], what);
        assert.equal(response.headers.get('location'), '/?login=failed', what);
        assert.equal(response.headers.get('set-cookie'), null, what);
    }

    //proof that the small server does notice requests
    await fetch(evil);
    assert.deepEqual(requests, ['GET /person']);
});

test('signing in always starts at Steam, whatever is added to the address', async t => {
    const { server, requests, address } = await setUp(t);
    const evil = `http://${address}/person`;
    const start = async path => {
        const response = await server.get(path, { redirect: 'manual' });
        assert.deepEqual(requests, [], path);
        assert.equal(response.status, 302, server.log());
        assert.equal(response.headers.get('set-cookie'), null);
        return response.headers.get('location');
    };
    const normal = await start('/auth/steam');
    assert.match(normal, /^https:\/\/steamcommunity\.com\/openid\/login\?/);
    assert.equal(new URL(normal).searchParams.get('openid.return_to'), SITE + RETURN);

    assert.equal(await start(`/auth/steam?openid_identifier=${encodeURIComponent(evil)}`), normal);
    assert.equal(await start(`/auth/steam?openid_identifier=${encodeURIComponent(evil)}&openid_identifier=${encodeURIComponent(evil)}`), normal);
    //replies only count on /auth/steam/return, even genuine ones
    assert.equal(await start(reply({ 'openid.claimed_id': evil, 'openid.identity': evil }, '/auth/steam')), normal);
    assert.equal(await start(reply({}, '/auth/steam')), normal);
});

test('each value in a reply has to be exactly what Steam sends for this site', async t => {
    const { server } = await setUp(t);
    const wrong = {
        'openid.ns': ['http://specs.openid.net/auth/1.1'],
        'openid.op_endpoint': ['https://steamcommunity.com/openid/login/', 'http://steamcommunity.com/openid/login'],
        'openid.claimed_id': [`${PERSON}/`, `${PERSON}#x`, `${PERSON}\n`, PERSON.replace('https', 'http'), PERSON.slice(0, -1), PERSON.replace(/\d$/, '3')],
        'openid.identity': [`${PERSON}/`, PERSON.replace(/\d$/, '3'), 'http://specs.openid.net/auth/2.0/identifier_select'],
        'openid.return_to': [`https://other.example${RETURN}`, `${SITE}${RETURN}?x=1`, `${SITE}/`],
    };
    const genuine = new URLSearchParams(returnPath(SITE).split('?')[1]);
    for (const [name, values] of Object.entries(wrong)) {
        for (const value of [...values, '', null, [genuine.get(name), genuine.get(name)]]) {
            await assertRefused(server, reply({ [name]: value }), `${name}: ${JSON.stringify(value)}`);
        }
    }
    await assertRefused(server, reply({ 'openid.signed': ['a', 'b'] }), 'any other value sent twice');
    await assertRefused(server, RETURN, 'no reply at all');
});
