//A new install has to work from an empty database, with the same tables the real one has.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { databaseUrl, readmeSchemaFiles, setUpDatabase, skip, tableSchemaFiles } from './database.js';
import { startServer } from './start-server.js';

test('the README runs every schema file', () => {
    const files = fs.readdirSync(new URL('..', import.meta.url)).filter(name => /^schema-.*\.sql$/.test(name));
    assert.deepEqual(readmeSchemaFiles().sort(), files.map(name => `server/${name}`).sort());
});

test('the README\'s schema files build a working database from nothing', { skip }, async t => {
    await setUpDatabase(t, { fakeData: true });
    const server = await startServer(t, { DATABASE_URL: databaseUrl });

    const prices = await (await server.get('/api/prices')).json();
    //the fake data has an older, cheaper price for this one too, which must not be shown
    assert.equal(prices['7:282'].data.FT.normal, 37.6);
    const items = await (await server.get('/api/item-prices')).json();
    assert.equal(items['469'].data, 1.65);
});

test('the schema files can be run a second time without losing prices', { skip }, async t => {
    const db = await setUpDatabase(t, { fakeData: true });
    const count = async () => (await db.query('SELECT count(*)::int AS n FROM price_history')).rows[0].n;
    const before = await count();
    for (const file of tableSchemaFiles()) {
        await db.query(fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf-8'));
    }
    assert.equal(await count(), before);
});

//copied from pg_restore --schema-only on a backup of the real database
const REAL_STRUCTURE = {
    price_history: {
        columns: [
            `id integer NOT NULL nextval('price_history_id_seq'::regclass)`,
            'def_index integer NOT NULL',
            'paint_index integer NOT NULL',
            'wear_tier text NOT NULL',
            'variant text NOT NULL',
            'market text NOT NULL',
            'price numeric(10,2) NOT NULL',
            'fetched_at timestamp with time zone NOT NULL CURRENT_TIMESTAMP',
        ],
        constraints: [
            'price_history_def_index_paint_index_wear_tier_variant_marke_key UNIQUE (def_index, paint_index, wear_tier, variant, market, fetched_at)',
            'price_history_pkey PRIMARY KEY (id)',
        ],
    },
    item_price_history: {
        columns: [
            `id integer NOT NULL nextval('item_price_history_id_seq'::regclass)`,
            'item_id text NOT NULL',
            'market text NOT NULL',
            'price numeric(10,2) NOT NULL',
            'fetched_at timestamp with time zone NOT NULL CURRENT_TIMESTAMP',
        ],
        constraints: [
            'item_price_history_item_id_market_fetched_at_key UNIQUE (item_id, market, fetched_at)',
            'item_price_history_pkey PRIMARY KEY (id)',
        ],
    },
};

test('the price tables match the real database', { skip }, async t => {
    const db = await setUpDatabase(t);
    const list = async (sql, table) => (await db.query(sql, [table])).rows.map(row => row.line);
    for (const [table, expected] of Object.entries(REAL_STRUCTURE)) {
        const columns = await list(`
            SELECT concat_ws(' ', attname, format_type(atttypid, atttypmod),
                             CASE WHEN attnotnull THEN 'NOT NULL' END, pg_get_expr(adbin, adrelid)) AS line
            FROM pg_attribute LEFT JOIN pg_attrdef ON adrelid = attrelid AND adnum = attnum
            WHERE attrelid = $1::regclass AND attnum > 0
            ORDER BY attnum`, table);
        //contype 'n' is Postgres 18 listing NOT NULL as a constraint too, which the column check already covers
        const constraints = await list(`
            SELECT conname || ' ' || pg_get_constraintdef(oid) AS line
            FROM pg_constraint WHERE conrelid = $1::regclass AND contype <> 'n' ORDER BY conname`, table);
        assert.deepEqual({ columns, constraints }, expected);
    }
});
