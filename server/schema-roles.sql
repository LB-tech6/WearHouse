-- Two limited logins, so the site and the sync scripts don't connect as the Postgres admin. If one of them is
-- ever broken into, this is all it can do to the database. Needs Postgres 17 or newer.
--
-- Run last, as the admin:
--   psql -U postgres -h localhost -d wearhouse -f schema-roles.sql
-- Then set your own passwords. Don't put them in this file, because the repo is public:
--   psql -U postgres -h localhost -d wearhouse
--   \password wearhouse_web
--   \password wearhouse_sync
--
-- Safe to run again, and it keeps the passwords. Run it again after schema-views.sql, which rebuilds the views
-- and so loses the permissions on them.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wearhouse_web') THEN
        CREATE ROLE wearhouse_web LOGIN PASSWORD 'change-me-website';
        RAISE WARNING 'wearhouse_web has a placeholder password. Change it now with: \password wearhouse_web';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wearhouse_sync') THEN
        CREATE ROLE wearhouse_sync LOGIN PASSWORD 'change-me-sync';
        RAISE WARNING 'wearhouse_sync has a placeholder password. Change it now with: \password wearhouse_sync';
    END IF;
END $$;

-- start from nothing, so what's below is always the full list
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM wearhouse_web, wearhouse_sync;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM wearhouse_web, wearhouse_sync;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wearhouse_web, wearhouse_sync;

-- ── The website ────────────────────────────────────────────────────────────

GRANT SELECT ON current_skin_markets, current_skin_cheapest, current_item_markets, current_item_cheapest, newest_price_date TO wearhouse_web;
GRANT SELECT, INSERT, UPDATE ON users TO wearhouse_web;
GRANT SELECT, INSERT, UPDATE, DELETE ON session TO wearhouse_web; -- signing out deletes the session

-- ── The sync scripts ───────────────────────────────────────────────────────

GRANT INSERT ON price_history, item_price_history TO wearhouse_sync;
GRANT USAGE ON SEQUENCE price_history_id_seq, item_price_history_id_seq TO wearhouse_sync; -- numbers the new rows

-- "ON CONFLICT (these columns) DO NOTHING" has to be able to look at them. Prices themselves stay unreadable.
GRANT SELECT (def_index, paint_index, wear_tier, variant, market, fetched_at) ON price_history TO wearhouse_sync;
GRANT SELECT (item_id, market, fetched_at) ON item_price_history TO wearhouse_sync;

-- MAINTAIN is what allows REFRESH MATERIALIZED VIEW. It's new in Postgres 17; before that only the owner could.
GRANT MAINTAIN ON current_skin_markets, current_skin_cheapest, current_item_markets, current_item_cheapest TO wearhouse_sync;
