//The trade-up grids drop from five columns to three and then two on small screens. This only reads the CSS: whether
//anything really scrolls sideways has to be checked in a browser.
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

for (const name of ['.tradeup-right', '.tradeup-possible-outcomes']) {
    test(`${name} fits small screens`, () => {
        assert.equal(columnsAt(1280, name).count, 5);
        assert.deepEqual(columnsAt(768, name), { count: 3, size: 'minmax(0, 1fr)' });
        assert.deepEqual(columnsAt(390, name), { count: 2, size: 'minmax(0, 1fr)' });
    });
}
