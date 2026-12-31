//Missing settings stop the server straight away with a message that says what to do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { startServer } from './start-server.js';

async function assertRefusesToStart(t, settings, name) {
    const server = await startServer(t, settings);
    const code = await Promise.race([server.exited, wait(3000, 'still running', { ref: false })]);
    assert.equal(code, 1, server.log());
    assert.match(server.log(), new RegExp(`${name} is not set`));
    assert.doesNotMatch(server.log(), /\n\s+at /); //a message, not a stack trace
}

//Always empty rather than left out: dotenv would fill in a variable that isn't there from a real server/.env
for (const [what, value] of [['empty', ''], ['only spaces', '  ']]) {
    test(`Steam login on and SESSION_SECRET ${what}`, t =>
        assertRefusesToStart(t, { STEAM_API_KEY: 'made-up', SESSION_SECRET: value }, 'SESSION_SECRET'));
    test(`DATABASE_URL ${what}`, t => assertRefusesToStart(t, { DATABASE_URL: value }, 'DATABASE_URL'));
}

test('without STEAM_API_KEY the site runs, just without login', async t => {
    const server = await startServer(t);
    assert.ok(server.running());
    assert.equal((await server.get('/')).status, 200);
    assert.equal(await (await server.get('/api/me')).json(), null);
});

test('with everything set, Steam login is on', async t => {
    const server = await startServer(t, { STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up' });
    assert.ok(server.running(), server.log());
    assert.doesNotMatch(server.log(), /sign-in disabled/);
});
