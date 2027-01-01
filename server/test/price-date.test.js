//"Prices from <date>" has to be the newest price, and must not read the whole price history to find it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl, setUpDatabase, skip } from './database.js';
import { startServer } from './start-server.js';
import { openFakePage } from './fake-page.js';

const newest = async server => (await (await server.get('/api/price-date')).json()).newest;

test('the date is the newest price of either kind', { skip }, async t => {
    const db = await setUpDatabase(t);
    const server = await startServer(t, { DATABASE_URL: databaseUrl });
    assert.equal(await newest(server), null); //no prices at all yet

    await db.query(`INSERT INTO price_history (def_index, paint_index, wear_tier, variant, market, price, fetched_at)
                    VALUES (7, 282, 'FT', 'normal', 'csfloat', 1, '2026-01-01 12:00+00'), (7, 282, 'FT', 'normal', 'csfloat', 1, '2026-01-02 12:00+00')`);
    assert.equal(await newest(server), '2026-01-02T12:00:00.000Z');
    await db.query(`INSERT INTO item_price_history (item_id, market, price, fetched_at) VALUES ('469', 'csfloat', 1, '2026-01-03 12:00+00')`);
    assert.equal(await newest(server), '2026-01-03T12:00:00.000Z');
});

test('finding the date reads one row from each table, not all of them', { skip }, async t => {
    const db = await setUpDatabase(t);
    await db.query(`INSERT INTO price_history (def_index, paint_index, wear_tier, variant, market, price, fetched_at)
                    SELECT n, 1, 'FT', 'normal', 'csfloat', 1, '2026-01-01' FROM generate_series(1, 20000) AS n;
                    INSERT INTO item_price_history (item_id, market, price, fetched_at)
                    SELECT n, 'csfloat', 1, '2026-01-01' FROM generate_series(1, 20000) AS n;
                    ANALYZE price_history, item_price_history`);
    const { rows } = await db.query('EXPLAIN (ANALYZE, FORMAT JSON) SELECT newest FROM newest_price_date');
    const scans = [];
    (function look(plan) {
        if (plan['Relation Name']) scans.push([plan['Index Name'], plan['Actual Rows']]);
        plan.Plans?.forEach(look);
    })(rows[0]['QUERY PLAN'][0].Plan);
    assert.deepEqual(scans.sort(), [['item_price_history_pkey', 1], ['price_history_pkey', 1]]);
});

test('the site leaves the line out when there is no date', async () => {
    const page = openFakePage(() => undefined); //every request fails, as on a database without the view
    const line = { textContent: '' };
    document.querySelectorAll = () => [line];
    const { showPriceDate } = await import('../../js/components/price-date.js');
    await showPriceDate();
    assert.equal(line.textContent, '');

    openFakePage(url => (url === '/api/price-date' ? { newest: '2026-01-02T12:00:00.000Z' } : undefined));
    document.querySelectorAll = () => [line];
    await showPriceDate(); //a failed request isn't remembered
    assert.equal(line.textContent, 'Prices from 2 Jan 2026');
    await page.takeHtml(0);
});
