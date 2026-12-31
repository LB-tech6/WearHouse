-- When the newest price was added, for "Prices from <date>" on the site. Run once per environment:
--   psql -U postgres -h localhost -d wearhouse -f schema-price-date.sql
-- and then schema-roles.sql again, which lets the website read it.
--
-- MAX(fetched_at) would read all of price_history, 40M rows, because no index starts with that column. Rows are only
-- ever added, so the last one added is also the newest, and the primary key finds that one straight away.
--
-- A normal view, so there's nothing to refresh. The website is only allowed to read this view, not the price tables.

CREATE OR REPLACE VIEW newest_price_date AS
SELECT GREATEST(
    (SELECT fetched_at FROM price_history ORDER BY id DESC LIMIT 1),
    (SELECT fetched_at FROM item_price_history ORDER BY id DESC LIMIT 1)
) AS newest; -- GREATEST skips a NULL, so one empty table is fine
