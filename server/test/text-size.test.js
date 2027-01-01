//Nothing on the site is smaller than 12px, which gets hard to read, above all on a phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const CSS = new URL('../../css/', import.meta.url);

test('no text is under 12px', () => {
    const tooSmall = [];
    for (const file of fs.readdirSync(CSS, { recursive: true }).filter(name => name.endsWith('.css'))) {
        const css = fs.readFileSync(new URL(file, CSS), 'utf-8');
        for (const [rule, size, unit] of css.matchAll(/font-size:\s*([\d.]+)(rem|em|px|%)/g)) {
            //em and % depend on what they're inside, so they can't be checked by reading the file
            assert.ok(unit === 'rem' || unit === 'px', `${file}: use rem in "${rule}"`);
            if (size * (unit === 'rem' ? 16 : 1) < 12) tooSmall.push(`${file}: ${rule}`);
        }
    }
    assert.deepEqual(tooSmall, []);
});
