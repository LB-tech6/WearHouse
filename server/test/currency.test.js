//Each currency has one sign, wherever the visitor is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';

openFakePage();
const { formatPrice, setCurrency } = await import('../../js/utils/currency.js');

test('US dollars are a plain $, and other dollars can be told apart', t => {
    const { NumberFormat } = Intl;
    t.after(() => { Intl.NumberFormat = NumberFormat; });
    for (const country of ['en-US', 'en-GB', 'en-CA', 'en-AU']) {
        Intl.NumberFormat = function (locale, options) { return new NumberFormat(country, options); };
        for (const [code, expected] of [['USD', '$1,033.65'], ['CAD', 'CA$1,033.65'], ['AUD', 'A$1,033.65']]) {
            setCurrency(code);
            assert.equal(formatPrice(1033.65), expected, `${code} in ${country}`);
        }
    }
});
