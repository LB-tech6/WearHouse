//"Prices from 2 Jan 2026", on every page that shows prices.
import { getPriceDate } from '../api/prices.js';
import { formatDate } from '../utils/format.js';

//put this in a page's HTML, then call showPriceDate() once the page is there
export const PRICE_DATE = '<p class="price-date"></p>';

export async function showPriceDate() {
    const date = await getPriceDate().catch(() => null);
    if (!date) return; //no prices yet, or it didn't load. The line stays empty and takes up no space
    document.querySelectorAll('.price-date').forEach(line => { line.textContent = `Prices from ${formatDate(date)}`; });
}
