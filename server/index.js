import './env.js'; // must stay the first import so env.js is loaded first
import express from 'express';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import pg from 'pg';
import { setupAuth } from './auth.js';
import { setupArmory } from './armory.js';
import { securityHeaders } from './security-headers.js';
import { apiLimit, authLimit } from './rate-limits.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SKINS_PATH = path.join(ROOT, 'data', 'skins.json');

//Without these the server would start and then fail on every request, so it's clearer not to start at all
function stopIfMissing(name, reason) {
    if (process.env[name]?.trim()) return;
    console.error(`Can't start: ${name} is not set. ${reason} Add it to server/.env (see server/.env.example).`);
    process.exit(1);
}
stopIfMissing('DATABASE_URL', 'It tells the server where the Postgres database is.');
if (process.env.STEAM_API_KEY) stopIfMissing('SESSION_SECRET', 'Steam sign-in is on (STEAM_API_KEY is set) and needs it to sign login cookies.');

const { Pool } = pg;
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    application_name: 'wearhouse-api',
});

//Restarting Postgres cuts the idle connections waiting in the pool. Without this listener that crashes the whole
//server; with it, the pool drops the dead connection and opens a new one for the next request.
pool.on('error', err => console.error('Lost a database connection, will reconnect:', err.message));

const app = express();
const PORT = process.env.PORT || 3001;

app.disable('x-powered-by'); //no need to advertise what the server runs on
app.use(securityHeaders());

//Behind the Cloudflare Tunnel every request arrives from the tunnel program, with the visitor's address in a
//header. This reads the last address in that header, the one Cloudflare adds, so a visitor can't fake it. It also
//tells the server the visitor is on https, which the login cookie needs.
app.set('trust proxy', 1);

//gzip every response - the price payloads are highly repetitive JSON and compress ~10:1
app.use(compression());

app.use('/css', express.static(path.join(ROOT, 'css')));
app.use('/js', express.static(path.join(ROOT, 'js')));
app.use('/data', express.static(path.join(ROOT, 'data')));
app.use('/assets', express.static(path.join(ROOT, 'assets')));
app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));

//nothing here may be stored by browsers or Cloudflare unless a route says so - only the price routes do
app.use(['/api', '/auth'], (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.use('/api', apiLimit);
app.use('/auth', authLimit);

setupAuth(app, pool);
setupArmory(app);

function buildSkinItemIdLookup() {
    const skins = JSON.parse(fs.readFileSync(SKINS_PATH, 'utf-8'));
    const lookup = new Map();
    for (const skin of skins) {
        if (!skin.itemIds) continue;
        for (const [key, itemId] of Object.entries(skin.itemIds)) {
            if (itemId == null) continue;
            lookup.set(`${skin.defIndex}:${skin.paintIndex}:${key}`, itemId);
        }
    }
    return lookup;
}
const skinItemIdLookup = buildSkinItemIdLookup();

//CS2Cap's tracked redirect pattern
function cs2capLink(provider, itemId) {
    return `https://cs2c.app/r/${provider}/${itemId}`;
}

//Prices are the same for everyone and only change when a sync runs, so browsers can reuse them for five minutes.
//After that they ask again, and get a short "not changed" reply instead of the whole list if nothing is new.
function sendPrices(res, prices) {
    res.set('Cache-Control', 'public, max-age=300').json(prices);
}

app.get('/api/prices', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT def_index, paint_index, wear_tier, variant, price FROM current_skin_cheapest`
        );

        const cache = {};
        for (const row of rows) {
            const key = `${row.def_index}:${row.paint_index}`;
            cache[key] ??= { data: {} };
            cache[key].data[row.wear_tier] ??= {};
            cache[key].data[row.wear_tier][row.variant] = Number(row.price); //pg returns NUMERIC as strings
        }

        sendPrices(res, cache);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load prices' });
    }
});

//The biggest number an INTEGER column can hold. Postgres gives an error for anything above it
const MAX_ID = 2147483647;

//"44" -> 44, and null for anything that isn't a plain whole number Postgres can look up
function parseId(text) {
    const id = /^\d+$/.test(text) ? Number(text) : null;
    return id !== null && id <= MAX_ID ? id : null;
}

//One skin's full per-market breakdown, fetched only when a detail page opens.
//  { wearTier: { variant: { market: { price, link } } } }
app.get('/api/prices/:defIndex-:paintIndex', async (req, res) => {
    const defIndex = parseId(req.params.defIndex);
    const paintIndex = parseId(req.params.paintIndex);
    if (defIndex === null || paintIndex === null) {
        return res.status(400).json({ error: 'Invalid skin id' });
    }

    try {
        const { rows } = await pool.query(
            `SELECT wear_tier, variant, market, price
             FROM current_skin_markets
             WHERE def_index = $1 AND paint_index = $2`,
            [defIndex, paintIndex]
        );

        const grid = {};
        for (const row of rows) {
            grid[row.wear_tier] ??= {};
            grid[row.wear_tier][row.variant] ??= {};

            const itemId = skinItemIdLookup.get(`${defIndex}:${paintIndex}:${row.wear_tier}:${row.variant}`);
            grid[row.wear_tier][row.variant][row.market] = {
                price: Number(row.price),
                link: itemId != null ? cs2capLink(row.market, itemId) : null,
            };
        }

        sendPrices(res, grid);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load skin prices' });
    }
});

//Same split for non-skin items (stickers, agents, charms, ...): cheapest in bulk...
app.get('/api/item-prices', async (req, res) => {
    try {
        const { rows } = await pool.query(`SELECT item_id, price FROM current_item_cheapest`);

        const cache = {};
        for (const row of rows) cache[row.item_id] = { data: Number(row.price) };

        sendPrices(res, cache);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load item prices' });
    }
});

//...and the full per-market breakdown for one item on demand
app.get('/api/item-prices/:id', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT market, price FROM current_item_markets WHERE item_id = $1`,
            [String(req.params.id)]
        );

        const markets = {};
        for (const row of rows) {
            markets[row.market] = {
                price: Number(row.price),
                link: cs2capLink(row.market, req.params.id),
            };
        }

        sendPrices(res, markets);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load item prices' });
    }
});

//When the newest price was added, or null if there are no prices yet
app.get('/api/price-date', async (req, res) => {
    try {
        const { rows: [{ newest }] } = await pool.query('SELECT newest FROM newest_price_date');
        sendPrices(res, { newest });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load the price date' });
    }
});

//Anything that goes wrong and isn't handled above ends up here. Express's own error page includes the full stack
//trace with file paths, so this keeps the details in the server's log and sends a short message instead.
//Has to stay last, and needs all four arguments or Express won't treat it as an error handler.
app.use((err, req, res, next) => {
    console.error(`${req.method} ${req.path} failed:`, err);
    if (res.headersSent) return next(err); //too late for a message, so let Express close the connection

    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({ error: status === 500 ? 'Something went wrong, please try again later' : 'Bad request' });
});

app.listen(PORT, () => console.log(`Price server listening on http://localhost:${PORT}`));