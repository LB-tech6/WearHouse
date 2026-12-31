//Logs and secrets stay out of git, whichever folder they end up in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../..', import.meta.url));
const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf-8' });
const skip = fs.existsSync(new URL('../../.git', import.meta.url)) ? false : 'not a git copy';

test('no log or .env file is in git', { skip }, () => {
    const files = git('ls-files').stdout.split('\n').filter(file => /\.log$|(^|\/)\.env$/.test(file));
    assert.deepEqual(files, []);
});

test('sync logs and .env files are ignored', { skip }, () => {
    //both sets of .bat files write a sync.log next to themselves
    for (const file of ['server/sync.log', 'scripts/sync.log', 'server/.env', '.env']) {
        assert.equal(git('check-ignore', '--no-index', '-q', file).status, 0, file);
    }
    assert.notEqual(git('check-ignore', '--no-index', '-q', 'server/.env.example').status, 0);
});
