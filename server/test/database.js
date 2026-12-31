//The database tests need an empty Postgres database they can wipe. They only run when TEST_DATABASE_URL is set,
//and only ever touch a database called wearhouse_test:
//  createdb wearhouse_test
//  TEST_DATABASE_URL=postgres:///wearhouse_test?host=/tmp npm test
import fs from 'node:fs';
import pg from 'pg';

const REPO = new URL('../../', import.meta.url);

export const databaseUrl = process.env.TEST_DATABASE_URL;
export const skip = databaseUrl ? false : 'needs TEST_DATABASE_URL';

//the schema files the README says to run, in the order it says to run them
export function readmeSchemaFiles() {
    const readme = fs.readFileSync(new URL('README.md', REPO), 'utf-8');
    return [...new Set([...readme.matchAll(/^.*\bpsql\b.*(server\/schema-[\w-]+\.sql)/gm)].map(match => match[1]))];
}

//Leaves out the logins, which belong to the whole Postgres server and so would be left behind on it afterwards.
//roles.test.js covers those, and cleans up.
export const tableSchemaFiles = () => readmeSchemaFiles().filter(file => file !== 'server/schema-roles.sql');

//Empties wearhouse_test, sets it up the way the README does, and returns an open connection to it. Takes the
//test's own context so the connection is closed when the test ends, pass or fail - an open one keeps Node running.
export async function setUpDatabase(t, { fakeData = false } = {}) {
    const db = new pg.Client({ connectionString: databaseUrl });
    t.after(() => db.end());
    await db.connect();
    const { rows: [{ name }] } = await db.query('SELECT current_database() AS name');
    if (name !== 'wearhouse_test') {
        throw new Error(`These tests wipe the database, so it has to be called wearhouse_test, not ${name}`);
    }

    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    const files = tableSchemaFiles();
    if (fakeData) files.push('server/test/seed.sql');
    for (const file of files) await db.query(fs.readFileSync(new URL(file, REPO), 'utf-8'));
    return db;
}
