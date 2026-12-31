//The setup steps match what the code actually needs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { startServer } from './start-server.js';

const SERVER = new URL('../', import.meta.url);
const read = path => fs.readFileSync(new URL(path, SERVER), 'utf-8');
const example = () => dotenv.parse(read('.env.example'));

test('.env.example and the README have every setting the code reads, and nothing extra', () => {
    const code = fs.readdirSync(SERVER).filter(name => name.endsWith('.js')).map(read).join('\n');
    const used = new Set([...code.matchAll(/process\.env\.(\w+)/g)].map(match => match[1]));
    used.add('SESSION_SECRET').delete('PORT'); //PORT has a default that suits everyone
    assert.deepEqual(Object.keys(example()).sort(), [...used].sort());
    for (const name of used) assert.match(read('../README.md'), new RegExp(`\`${name}\``));
});

test('a copied .env.example starts the server, with login off until there is a real key', async t => {
    const server = await startServer(t, example());
    assert.ok(server.running(), server.log());
    assert.match(server.log(), /sign-in disabled/);
});

test('the Node version is the same in package.json and the README, and new enough for every package', () => {
    const wanted = Number(JSON.parse(read('package.json')).engines?.node.match(/^>=(\d+)$/)?.[1]);
    assert.ok(read('../README.md').includes(`Node ${wanted} or newer`));
    for (const [name, { engines }] of Object.entries(JSON.parse(read('package-lock.json')).packages)) {
        const needs = Number(engines?.node?.match(/^>=\s*(\d+)/)?.[1] ?? 0);
        assert.ok(needs <= wanted, `${name} needs Node ${needs}`);
    }
});
