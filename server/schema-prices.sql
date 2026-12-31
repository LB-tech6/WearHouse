-- Price history tables. Run once per environment, before the other schema files - the indexes and
-- views are built on top of these:
--   psql -U postgres -h localhost -d wearhouse -f schema-prices.sql
--
-- Both are append-only logs written by the sync scripts: every sync adds a new row per price, and
-- nothing is ever updated in place.

-- One row per skin, wear, variant and market each time sync-skin-prices.js runs.
CREATE TABLE IF NOT EXISTS price_history (
    id          SERIAL PRIMARY KEY,
    def_index   INTEGER NOT NULL,       -- def_index + paint_index identify a skin in data/skins.json
    paint_index INTEGER NOT NULL,
    wear_tier   TEXT NOT NULL,          -- FN, MW, FT, WW or BS
    variant     TEXT NOT NULL,          -- normal or stattrak
    market      TEXT NOT NULL,          -- key from data/cs2capmarkets.json, e.g. csfloat
    price       NUMERIC(10,2) NOT NULL, -- US dollars
    fetched_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (def_index, paint_index, wear_tier, variant, market, fetched_at)
);

-- The same for everything that isn't a skin (stickers, agents, cases, ...), from sync-item-prices.js.
CREATE TABLE IF NOT EXISTS item_price_history (
    id         SERIAL PRIMARY KEY,
    item_id    TEXT NOT NULL,           -- CS2Cap's item id, the "id" in data/*.json
    market     TEXT NOT NULL,
    price      NUMERIC(10,2) NOT NULL,  -- US dollars
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (item_id, market, fetched_at)
);
