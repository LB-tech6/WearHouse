# WearHouse

A price comparison site for CS2 skins. It pulls prices from 41 marketplaces, keeps a history of
them in Postgres, and shows the cheapest one per item so you don't have to check each site yourself.
There's also a trade-up calculator that works out the real odds of each possible outcome.

![Explore page](assets/Images/explorePage.png)

## What it does

- **Explore** every skin, case, collection, sticker capsule and souvenir package in the game, grouped
  by weapon type. 2,126 skins and 11,120 stickers, plus agents, charms, patches, music kits, graffiti
  and pins.
- **Compare prices** across 41 markets. Grids show the cheapest price; open a skin and you get the
  full per-market breakdown with links to buy.
- **Trade-up calculator** that takes 10 inputs and gives you the probability of every outcome,
  including the gold (knife/glove) trade-ups, with profit indicators against live prices.
- **Sign in with Steam**, which is there for the inventory features that aren't built yet.
- **Armory price model**, a private Python model that forecasts what skins do when a collection leaves the game.
  The page describes it to visitors, and only sends the model itself to my own Steam account
  (`server/armory.js`).

The inventory page is a placeholder. Everything else works.

## How it's built

No framework and no build step. The front end is plain ES modules served straight to the browser,
with a hash router that swaps out a `#app` div. Open `index.html` through the server and it runs.

The back end is two separate programs that only talk to each other through the database:

| | Sync scripts | API server |
|---|---|---|
| Files | `server/sync-*.js` | `server/index.js` |
| Runs | On a schedule | Per request |
| Does | CS2Cap API into Postgres | Postgres out to the browser |

That split is the whole design. The sync is slow and nobody is waiting on it, so anything expensive
gets done there instead of on the request path.

## The performance problem

This is the part of the project I'd point at first.

`price_history` is append-only. It's at around 40 million rows and grew by about 2 million a day 
(I'm no longer subscribed to the api so it's not fetching prices anymore). The original
`/api/prices` found the newest price per skin with `DISTINCT ON ... ORDER BY fetched_at DESC`,
which meant scanning the entire table on every single request. That was 11.5 seconds on an SSD, and
hours on a Raspberry Pi, where the sort spilled a 22MB temp file onto an SD card.

Two things fixed it.

**Move the work to write time.** The data only changes once per sync, so computing the latest price
per item on every request was pointless. It now lives in materialized views that the sync scripts
refresh when they finish (`server/schema-views.sql`). Refreshing happens `CONCURRENTLY`, so the site
keeps serving the previous snapshot while the new one builds.

**Stop sending data nobody reads.** The bulk `/api/prices` endpoint used to return every market's
price for every skin, but the grids only ever called `Math.min()` on them. It now returns just the
cheapest, and detail pages fetch the full breakdown for one skin when you open it.

```
Query time    11,468ms  ->  0.6ms
Payload          ~29MB  ->  54KB gzipped
```

`server/schema-indexes.sql` has the earlier round of this, where matching an index to the query's
exact sort order took a 400k-row version from 1072ms to 243ms.

## Trade-up probabilities

`js/utils/tradeup-probability.js` works out the odds for a trade-up contract. The straightforward
part is that outcome chances are weighted by how many skins each collection contributes. The fiddly
part is gold trade-ups, where you have to account for knife model, finish, and phase.

Doppler phases aren't uniform, and Chroma cases use a different phase table from every other case,
so the same knife has different doppler odds depending on which case it came from. Those weights are in
`PHASE_WEIGHTS`.

There are 34 tests in `js/utils/tradeup-probability.test.js`, checked against real case pools pulled
from `crates.json` rather than made-up data. No test runner is installed, so it's a plain Node script:

```
node js/utils/tradeup-probability.test.js
```

## Running it

**Prices need a paid API.** They come from [CS2Cap](https://cs2c.app), and the sync scripts need a key
from there. Without one you can still run the whole site: the catalog is already in `data/`, and there
are some made-up prices to try it with.

You need:

- **Node 22 or newer** (tested on 22, 24 and 26)
- **Postgres 17 or newer** (the sync login uses a permission that 16 and older don't have)

Run everything below from the top folder of the repo.

### 1. Install Postgres

- **Mac:** install [Postgres.app](https://postgresapp.com), open it and press Initialize. Then run
  `export PATH="/Applications/Postgres.app/Contents/Versions/latest/bin:$PATH"` so the terminal can
  find `psql`.
- **Linux and Raspberry Pi:** `sudo apt install postgresql`, then check `psql --version`. If it's older
  than 17, add [the official Postgres packages](https://www.postgresql.org/download/linux/) first.
- **Windows:** use [the installer](https://www.postgresql.org/download/windows/), then add
  `C:\Program Files\PostgreSQL\17\bin` to your PATH.

### 2. Create the database

Mac:

```bash
createdb wearhouse
psql -d wearhouse -f server/schema-prices.sql
psql -d wearhouse -f server/schema-auth.sql
psql -d wearhouse -f server/schema-indexes.sql
psql -d wearhouse -f server/schema-views.sql
psql -d wearhouse -f server/schema-price-date.sql
psql -d wearhouse -f server/schema-roles.sql
```

Linux, where the admin is a separate user called `postgres`:

```bash
sudo -u postgres createdb wearhouse
for part in prices auth indexes views price-date roles; do
    sudo -u postgres psql -d wearhouse < server/schema-$part.sql
done
```

Windows: the same as Mac, with `-U postgres -h localhost` after each `createdb` and `psql`.

### 3. Install and configure

```bash
npm install --prefix server
cp server/.env.example server/.env     # Windows: copy server\.env.example server\.env
```

Then fill in `server/.env`:

- `DATABASE_URL` - Postgres connection string for the website. Always needed.
- `SYNC_DATABASE_URL` - Postgres connection string for the sync scripts. Leave it out and they use
  `DATABASE_URL`.
- `CS2CAP_API_KEY` - only for the sync scripts, from cs2c.app (paid)
- `STEAM_API_KEY` - for sign-in, from steamcommunity.com/dev/apikey. Leave it empty and the site
  still works, just without login.
- `SESSION_SECRET` - any long random string. Needed if `STEAM_API_KEY` is set.
- `BASE_URL` - where the browser actually reaches the site. Steam redirects back to it after login,
  so it has to match. If it starts with `https://`, login only works over https.
- `OWNER_STEAM_ID` and `ARMORY_DASHBOARD` - the Steam account that gets the private Armory page, and the
  file it gets. Leave both empty and everyone sees the description.

This prints a good random value, for the passwords in the next step and for `SESSION_SECRET`:

```bash
node -e "console.log(crypto.randomBytes(24).toString('hex'))"
```

### 4. Set the database passwords

`schema-roles.sql` makes two logins, so nothing that runs day to day connects as the Postgres admin:

| Login | Used by | Can do |
| --- | --- | --- |
| `wearhouse_web` | the website, in `DATABASE_URL` | read current prices, save users and their sessions |
| `wearhouse_sync` | the sync scripts, in `SYNC_DATABASE_URL` | add new prices and refresh the current ones |

They start with placeholder passwords that anyone can read in this repo, so change both straight away:

```bash
psql -d wearhouse -c "\password wearhouse_web"
psql -d wearhouse -c "\password wearhouse_sync"
```

On Linux put `sudo -u postgres` in front, and on Windows add `-U postgres -h localhost` as before.
Then put the same passwords in `server/.env`:

```
DATABASE_URL=postgres://wearhouse_web:website_password@localhost:5432/wearhouse
SYNC_DATABASE_URL=postgres://wearhouse_sync:sync_password@localhost:5432/wearhouse
```

Keep using the admin login for the `schema-*.sql` files. If you ever run `schema-views.sql` again, run
`schema-roles.sql` after it, because rebuilding the views drops the permissions on them.

### 5. Get some prices

With a CS2Cap key:

```bash
node server/sync-skin-prices.js
node server/sync-item-prices.js
```

Without one, load the made-up prices. They only cover a few items, and shouldn't go in a database that
has real ones:

```bash
psql -d wearhouse -f server/test/seed.sql     # Linux: sudo -u postgres psql -d wearhouse < server/test/seed.sql
```

### 6. Start it

```bash
npm start --prefix server             # http://localhost:3001
```

To put it on a Raspberry Pi with its own domain, follow [pi/README.md](pi/README.md).

### Keeping it up to date

The price syncs are what you run on a schedule. `sync-skins.bat` and `sync-items.bat` are there for
Windows Task Scheduler and log to `sync.log`. On Mac and Linux, `crontab -e` does the same job:

```
0 6 * * * cd /path/to/wearhouse/server && /usr/bin/node sync-skin-prices.js >> sync.log 2>&1
```

`node scripts/sync-catalog.js` updates the catalog in `data/` when new skins come out. It needs the
CS2Cap key too, and you don't need it to get started.

Both sync scripts are rate limited to 40 requests a minute, spaced evenly rather than fired in a
burst, and back off on a 429 using the `Retry-After` the API sends. A full run is tens of thousands
of rows, inserted 500 at a time.

### Tests

```bash
npm test --prefix server
```

The database tests are skipped unless you give them an empty database called `wearhouse_test`, which they
wipe each time. They need the admin login:

```bash
createdb wearhouse_test
TEST_DATABASE_URL="postgres:///wearhouse_test?host=/tmp" npm test --prefix server
```

## Data

Catalog data (names, images, rarities, float ranges, case contents) comes from
[ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API). Prices come from
[CS2Cap](https://cs2c.app), which aggregates the 41 markets.

Neither is affiliated with Valve, and neither am I.

## Not done yet

- Inventory page is a stub
- `price_history` has no retention policy, so at 2M rows a day it will need partitioning or
  rolling old rows into daily aggregates
