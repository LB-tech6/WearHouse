//When Postgres restarts it cuts every open connection. The server has to carry on and reconnect, not crash.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';

test('the server survives losing its database connections', { skip }, async t => {
    const db = await setUpDatabase(t, { fakeData: true });
    const server = await startServer(t, { DATABASE_URL: databaseUrl });
    assert.equal((await server.get('/api/prices')).status, 200);

    //what a restart does to a connection, without restarting the whole of Postgres
    const { rowCount } = await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'wearhouse-api'`);
    assert.ok(rowCount > 0);
    await wait(300);

    assert.ok(server.running(), server.log());
    assert.match(server.log(), /lost a database connection/i);
    assert.equal((await server.get('/api/prices')).status, 200);
});

//The sync scripts call a paid API, so they are never run here. This only checks the handler is there.
for (const file of ['sync-skin-prices.js', 'sync-item-prices.js']) {
    test(`${file} handles lost connections too`, () => {
        assert.match(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf-8'), /pool\.on\('error'/);
    });
}
