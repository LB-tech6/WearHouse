//Skin ids that Postgres can't look up are the visitor's mistake (400), not a server error (500).
import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';

test('impossible skin ids are refused before they reach the database', async t => {
    const server = await startServer(t); //has no database, so anything let through would be a 500
    for (const id of ['99999999999999999999-1', '1-99999999999999999999', '2147483648-1', '1-2147483648', '1--1', '1.5-1', '1e3-1', '0x10-1', '%20-1', 'ak-1']) {
        const response = await server.get(`/api/prices/${id}`);
        assert.equal(response.status, 400, id);
        assert.deepEqual(await response.json(), { error: 'Invalid skin id' });
    }
});

test('every possible id still works', { skip }, async t => {
    await setUpDatabase(t, { fakeData: true });
    const server = await startServer(t, { DATABASE_URL: databaseUrl });
    for (const id of ['0-0', '2147483647-2147483647']) {
        const response = await server.get(`/api/prices/${id}`);
        assert.equal(response.status, 200, id);
        assert.deepEqual(await response.json(), {}); //fine to ask for, there's just nothing there
    }
    assert.ok((await (await server.get('/api/prices/7-282')).json()).FT.normal);
});
