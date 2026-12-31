//The possible outcomes drop from five columns to three and then two on small screens, and the picked skins become one
//row that scrolls by itself. This only reads the CSS: whether the page scrolls sideways has to be checked in a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../../css/pages/tradeup.css', import.meta.url), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');

//the last rule for this class that applies at this width, which is the one the browser uses
function columnsAt(width, name) {
    let columns = null;
    for (const [, before, selectors, body] of css.matchAll(/(@media \(max-width: \d+px\) \{)?\s*([^{}@]+)\{([^{}]*)\}/g)) {
        if (before) columnsAt.limit = Number(before.match(/\d+/)[0]);
        const limit = columnsAt.limit ?? Infinity;
        const count = body.match(/grid-template-columns: repeat\((\d+), (.+)\);/);
        if (count && width <= limit && selectors.split(',').some(selector => selector.trim() === name)) {
            columns = { count: Number(count[1]), size: count[2] };
        }
    }
    columnsAt.limit = undefined;
    return columns;
}

test('the possible outcomes fit small screens', () => {
    assert.equal(columnsAt(1280, '.tradeup-possible-outcomes').count, 5);
    assert.deepEqual(columnsAt(768, '.tradeup-possible-outcomes'), { count: 3, size: 'minmax(0, 1fr)' });
    assert.deepEqual(columnsAt(390, '.tradeup-possible-outcomes'), { count: 2, size: 'minmax(0, 1fr)' });
});

test('the picked skins are a grid on a computer and a sideways row on small screens', () => {
    assert.deepEqual(columnsAt(1280, '.tradeup-right'), { count: 5, size: 'minmax(0, 1fr)' });
    const small = css.slice(css.indexOf('@media (max-width: 900px)'), css.indexOf('@media (max-width: 640px)'));
    const [, row] = small.match(/\.tradeup-right \{([^}]*)\}/);
    assert.match(row, /display: flex/);
    assert.match(row, /overflow-x: auto/);
});
