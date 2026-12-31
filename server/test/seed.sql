-- Made-up prices and one made-up user, so the site has something to show without the paid price API.
-- Only for a test database such as wearhouse_test. Never run this on the real one.
--   psql -d wearhouse_test -f server/test/seed.sql
--
-- The item ids are real ones from data/*.json. Every price, and the user, is invented.

-- Two snapshots per price. The older one is deliberately cheaper: the site must show the newest price,
-- not the lowest price ever seen, so a wrong "latest price" query gives visibly wrong numbers.
INSERT INTO price_history (def_index, paint_index, wear_tier, variant, market, price, fetched_at)
SELECT skin.def_index, skin.paint_index, wear.tier, variant.name, market.name,
       round(skin.base * wear.factor * variant.factor * market.factor * snapshot.factor, 2),
       snapshot.fetched_at
FROM (
    VALUES
        (7, 282, 40.00),       -- AK-47 | Redline
        (9, 344, 9000.00),     -- AWP | Dragon Lore
        (16, 309, 4500.00),    -- M4A4 | Howl
        -- the whole Dreams & Nightmares collection, so a trade-up can be filled in
        (7, 1141, 55.00), (34, 1134, 30.00),
        (33, 1133, 9.00), (2, 1126, 8.00), (10, 1127, 8.50),
        (26, 1125, 1.90), (25, 1135, 1.80), (11, 1129, 1.70), (60, 1130, 2.40), (61, 1136, 2.60),
        (23, 1137, 0.40), (38, 1139, 0.35), (29, 1140, 0.38), (32, 1138, 0.45), (17, 1131, 0.42),
        (27, 1132, 0.36), (3, 1128, 0.41)
) AS skin (def_index, paint_index, base)
CROSS JOIN (VALUES ('FN', 2.0), ('MW', 1.4), ('FT', 1.0), ('WW', 0.9), ('BS', 0.8)) AS wear (tier, factor)
CROSS JOIN (VALUES ('normal', 1.0), ('stattrak', 1.8)) AS variant (name, factor)
CROSS JOIN (VALUES ('csfloat', 1.00), ('skinport', 1.06), ('buff163', 0.94)) AS market (name, factor)
CROSS JOIN (
    VALUES (TIMESTAMPTZ '2026-01-01 00:00+00', 0.5), (TIMESTAMPTZ '2026-01-02 00:00+00', 1.0)
) AS snapshot (fetched_at, factor);

-- Knives from the same case, so the gold trade-up has prices too: Gamma Doppler phases, Bright Water, Freehand
INSERT INTO price_history (def_index, paint_index, wear_tier, variant, market, price, fetched_at)
SELECT knife.def_index, finish.paint_index, wear.tier, variant.name, 'csfloat',
       round(knife.base * finish.factor * wear.factor * variant.factor, 2),
       TIMESTAMPTZ '2026-01-02 00:00+00'
FROM (VALUES (509, 180.00), (512, 170.00), (514, 190.00), (515, 900.00), (516, 150.00)) AS knife (def_index, base)
CROSS JOIN (
    VALUES (568, 6.0), (569, 1.6), (570, 1.8), (571, 1.5), (572, 1.7), (579, 1.0), (581, 1.1)
) AS finish (paint_index, factor)
CROSS JOIN (VALUES ('FN', 1.0), ('MW', 0.9), ('FT', 0.7), ('WW', 0.65)) AS wear (tier, factor)
CROSS JOIN (VALUES ('normal', 1.0), ('stattrak', 1.2)) AS variant (name, factor);

INSERT INTO item_price_history (item_id, market, price, fetched_at)
SELECT item.id, market.name, round(item.base * market.factor * snapshot.factor, 2), snapshot.fetched_at
FROM (
    VALUES
        ('19403', 1.20),       -- sticker: frozen (Holo) | Budapest 2025
        ('40908', 3.40),       -- sticker: B'nana Strike
        ('1', 6.50),           -- agent
        ('3308', 4.10),        -- charm: Lil' Ava
        ('3557', 0.90),        -- patch: Crazy Banana
        ('3386', 5.00),        -- music kit
        ('39000', 7.25),       -- music kit: Repiet & Julia Kleijn
        ('604', 0.10),         -- graffiti
        ('76', 12.00),         -- pin
        ('469', 1.75)          -- Dreams & Nightmares Case
) AS item (id, base)
CROSS JOIN (VALUES ('csfloat', 1.00), ('skinport', 1.06), ('buff163', 0.94)) AS market (name, factor)
CROSS JOIN (
    VALUES (TIMESTAMPTZ '2026-01-01 00:00+00', 0.5), (TIMESTAMPTZ '2026-01-02 00:00+00', 1.0)
) AS snapshot (fetched_at, factor);

INSERT INTO users (steam_id, display_name, avatar, profile_url)
VALUES ('76561190000000001', 'Test User', NULL, 'https://steamcommunity.com/profiles/76561190000000001');

REFRESH MATERIALIZED VIEW current_skin_markets;
REFRESH MATERIALIZED VIEW current_skin_cheapest;
REFRESH MATERIALIZED VIEW current_item_markets;
REFRESH MATERIALIZED VIEW current_item_cheapest;
