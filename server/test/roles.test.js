//The two limited database logins can do their own job and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';

const FAKE_STEAM = new URL('./fake-steam.js', import.meta.url).href;
const { returnPath, STEAM_ID } = await import(FAKE_STEAM);
const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf-8');
const ROLES = ['wearhouse_web', 'wearhouse_sync'];

//logins belong to the whole Postgres server, not one database, so any that this test adds are removed again
async function setUpRoles(t) {
    const db = await setUpDatabase(t, { fakeData: true });
    const { rows } = await db.query('SELECT rolname FROM pg_roles WHERE rolname = ANY($1)', [ROLES]);
    const added = ROLES.filter(role => !rows.some(row => row.rolname === role));
    await db.query(read('schema-roles.sql'));
    return { db, removeRoles: async () => {
        await db.query('RESET ROLE');
        for (const role of added) await db.query(`DROP OWNED BY ${role}; DROP ROLE ${role}`);
    } };
}

function databaseTest(name, run) {
    test(name, { skip }, async t => {
        const { db, removeRoles } = await setUpRoles(t);
        try { await run(t, db); } finally { await removeRoles(); }
    });
}

databaseTest('each login has exactly the permissions it needs', async (t, db) => {
    await db.query(read('schema-roles.sql')); //running it twice is fine
    const { rows } = await db.query(`
        SELECT role, relname, string_agg(privilege, ' ' ORDER BY privilege) AS can
        FROM pg_class, unnest($1::text[]) AS role,
             unnest('{SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN}'::text[]) AS privilege
        WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'm', 'v') AND has_table_privilege(role, oid, privilege)
        GROUP BY role, relname`, [ROLES]);
    const views = can => Object.fromEntries(['current_skin_markets', 'current_skin_cheapest', 'current_item_markets', 'current_item_cheapest'].map(view => [view, can]));
    const actual = role => Object.fromEntries(rows.filter(row => row.role === role).map(row => [row.relname, row.can]));
    assert.deepEqual(actual('wearhouse_web'), { ...views('SELECT'), newest_price_date: 'SELECT', users: 'INSERT SELECT UPDATE', session: 'DELETE INSERT SELECT UPDATE' });
    assert.deepEqual(actual('wearhouse_sync'), { ...views('MAINTAIN'), price_history: 'INSERT', item_price_history: 'INSERT' });

    const { rows: roles } = await db.query('SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls AS admin FROM pg_roles WHERE rolname = ANY($1)', [ROLES]);
    assert.deepEqual(roles, [{ admin: false }, { admin: false }]);
    for (const role of ROLES) {
        await db.query(`SET ROLE ${role}`);
        await assert.rejects(db.query('CREATE TABLE public.sneaky (id INT)'), /permission denied/);
        await assert.rejects(db.query('SELECT price FROM price_history'), /permission denied/);
        await db.query('RESET ROLE');
    }
});

databaseTest('the whole site works with the website login', async (t, db) => {
    const asWebsite = new URL(databaseUrl);
    asWebsite.searchParams.set('options', '-c role=wearhouse_web');
    const server = await startServer(t, {
        DATABASE_URL: asWebsite.href, BASE_URL: 'http://localhost:3001',
        STEAM_API_KEY: 'made-up', SESSION_SECRET: 'made-up', NODE_OPTIONS: `--import=${FAKE_STEAM}`,
    });
    for (const path of ['/api/prices', '/api/prices/7-282', '/api/item-prices', '/api/item-prices/469', '/api/price-date']) {
        assert.equal((await server.get(path)).status, 200, server.log());
    }
    //twice, because the first time adds the user and the second updates them
    for (let time = 1; time <= 2; time++) {
        const back = await server.get(returnPath('http://localhost:3001'), { redirect: 'manual' });
        assert.equal(back.headers.get('location'), '/', server.log());
        const headers = { Cookie: back.headers.get('set-cookie').split(';')[0] };
        assert.equal((await (await server.get('/api/me', { headers })).json()).steam_id, STEAM_ID);
        assert.equal((await server.get('/auth/logout', { method: 'POST', headers })).status, 200);
        assert.equal(await (await server.get('/api/me', { headers })).json(), null);
    }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM session')).rows[0].n, 0);
    assert.doesNotMatch(server.log(), /permission denied/);
});

//the scripts themselves call a paid API, so this runs the same SQL they do instead
databaseTest('the sync login can add prices and refresh the views', async (t, db) => {
    await db.query('SET ROLE wearhouse_sync');
    const onConflict = file => read(file).match(/ON CONFLICT \([^)]+\) DO NOTHING/)[0];
    await db.query(`INSERT INTO price_history (def_index, paint_index, wear_tier, variant, market, price)
                    VALUES (7, 282, 'FT', 'normal', 'csfloat', 1.23) ${onConflict('sync-skin-prices.js')}`);
    await db.query(`INSERT INTO item_price_history (item_id, market, price)
                    VALUES ('469', 'csfloat', 0.12) ${onConflict('sync-item-prices.js')}`);
    const refreshes = ['sync-skin-prices.js', 'sync-item-prices.js'].flatMap(file => read(file).match(/REFRESH MATERIALIZED VIEW \w+ \w+/g));
    assert.equal(refreshes.length, 4);
    for (const refresh of refreshes) await db.query(refresh);

    await db.query('RESET ROLE');
    const { rows } = await db.query(`SELECT price FROM current_skin_cheapest WHERE def_index = 7 AND paint_index = 282 AND wear_tier = 'FT' AND variant = 'normal'
                                     UNION ALL SELECT price FROM current_item_cheapest WHERE item_id = '469'`);
    assert.deepEqual(rows.map(row => row.price), ['1.23', '0.12']);
});

for (const file of ['sync-skin-prices.js', 'sync-item-prices.js']) {
    test(`${file} uses its own login when there is one`, () => {
        assert.match(read(file), /connectionString: process\.env\.SYNC_DATABASE_URL \|\| process\.env\.DATABASE_URL/);
    });
}
