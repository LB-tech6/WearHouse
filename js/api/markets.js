import { cachedJson } from './json-cache.js';

const loadMarkets = cachedJson('data/cs2capmarkets.json', 'Failed to load cs2capmarkets.json');

let _cache = null;

//keyed by lowercase provider key (e.g. "csfloat") to match price objects' keys directly. cs2capmarkets.json itself
//is keyed by the display name ("CSFloat"), which is kept as each market's name
export async function getMarkets() {
    if (!_cache) _cache = loadMarkets().then(raw => Object.fromEntries(Object.entries(raw).map(([name, m]) => [m.key, { ...m, name }])));
    return _cache;
}
