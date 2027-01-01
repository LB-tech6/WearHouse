//Starts the real server as its own process on a free port, the same way `npm start` does.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));

async function freePort() {
    const probe = net.createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();
    probe.close();
    return port;
}

//Every setting is passed in, even the unused ones. dotenv only fills in variables that aren't set at all, so an
//empty one here is what stops a test from picking up the real passwords and keys in server/.env.
//The default DATABASE_URL points at a port nothing listens on, for tests that don't need a database.
//The server is stopped when the test (t) ends.
export async function startServer(t, settings = {}) {
    const port = await freePort();
    const child = spawn(process.execPath, ['index.js'], {
        cwd: SERVER_DIR,
        env: {
            PATH: process.env.PATH,
            PORT: port,
            DATABASE_URL: 'postgres://nobody@127.0.0.1:1/nothing',
            SYNC_DATABASE_URL: '',
            STEAM_API_KEY: '',
            SESSION_SECRET: '',
            BASE_URL: '',
            CS2CAP_API_KEY: '',
            OWNER_STEAM_ID: '',
            ARMORY_DASHBOARD: '',
            NODE_ENV: '',
            ...settings,
        },
    });

    let log = '';
    const exited = once(child, 'exit').then(([code]) => code);
    t.after(async () => { child.kill(); await exited; });
    const listening = new Promise(resolve => {
        for (const stream of [child.stdout, child.stderr]) {
            stream.on('data', chunk => { log += chunk; if (log.includes('listening on')) resolve(); });
        }
    });
    await Promise.race([listening, exited]);

    const url = `http://localhost:${port}`;
    return {
        url,
        exited, //resolves to the exit code
        running: () => child.exitCode === null && child.signalCode === null,
        log: () => log,
        get: (path, options) => fetch(url + path, options),
    };
}
