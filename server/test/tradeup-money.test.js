//A skin with no price must not count as $0, which would make a trade-up look cheaper and more profitable than it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakePage } from './fake-page.js';
import { tradeupMoney } from '../../js/utils/tradeup-money.js';

openFakePage(() => []);
const { outcomesSummary } = await import('../../js/pages/tradeup.js');

const TEN = Array(10).fill(2);
const RESULTS = [{ price: 50, probability: 0.25 }, { price: 10, probability: 0.75 }];
const labels = html => [...html.matchAll(/tradeup-outcome-label">([^<]*)</g)].map(match => match[1]);
const summary = (inputs, results, names) => outcomesSummary({ averageFloat: 0.1, ...tradeupMoney(inputs, results), unpricedInputs: [], unpricedOutcomes: [], ...names });

test('with every price known, the cost and profit are worked out', () => {
    assert.deepEqual(tradeupMoney(TEN, RESULTS), {
        cost: 20,
        profit: { chance: '25.00', profitability: '100.00', average: 0, max: 30, min: -10 },
    });
    const html = summary(TEN, RESULTS);
    assert.deepEqual(labels(html), ['Avg Adjusted Float', 'Cost', 'Profit Chances', 'Profitability', 'Average Profit', 'Max Profit', 'Max Loss']);
    assert.doesNotMatch(html, /No price/);
});

test('an added skin with no price hides the cost and the profit, and is named', () => {
    const inputs = [...TEN.slice(1), null];
    assert.deepEqual(tradeupMoney(inputs, RESULTS), { cost: null, profit: null });
    const html = summary(inputs, RESULTS, { unpricedInputs: ['AK-47 | Jaguar (Field-Tested)', 'AK-47 | Jaguar (Field-Tested)'] });
    assert.deepEqual(labels(html), ['Avg Adjusted Float']);
    assert.equal(html.match(/AK-47 \| Jaguar \(Field-Tested\)/g).length, 1); //once, however many were added
    assert.doesNotMatch(html, /\$\d/);
});

test('a possible result with no price hides the profit but not the cost, and is named', () => {
    const results = [RESULTS[0], { price: null, probability: 0.75 }];
    assert.deepEqual(tradeupMoney(TEN, results), { cost: 20, profit: null });
    const html = summary(TEN, results, { unpricedOutcomes: ['M4A4 | Howl (Factory New)'] });
    assert.deepEqual(labels(html), ['Avg Adjusted Float', 'Cost']);
    assert.match(html, /possible results:<\/strong> M4A4 \| Howl \(Factory New\)\./);
});

test('a price of $0 that somebody typed in is a real price', () => {
    assert.equal(tradeupMoney([0, 5], RESULTS).cost, 5);
});

test('a long list of names is cut short, and names are escaped', () => {
    const html = summary(TEN, [{ price: null }], { unpricedOutcomes: ['<img src=x>', 'b', 'c', 'd', 'e', 'f', 'g'] });
    assert.match(html, /&lt;img src=x&gt;, b, c, d, e and 2 more, marked on their cards\./);
    assert.doesNotMatch(html, /<img/);
});
