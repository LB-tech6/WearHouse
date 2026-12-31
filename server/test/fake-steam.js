//Loaded into the server before it starts (see login.test.js), so signing in can be tested without a Steam account.
//It answers the requests the server makes to Steam during a login and lets through ones to this computer, which
//login-requests.test.js listens for. It refuses anything else, so a test never reaches the real Steam.
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

//required, not imported: axios ships two separate copies, and the login library uses this one
const axios = createRequire(import.meta.url)('axios');

export const STEAM_ID = '76561190000000002';
const LOGIN = 'https://steamcommunity.com/openid/login';

const realRequest = axios.getAdapter(axios.defaults.adapter);
axios.defaults.adapter = async config => {
    if (new URL(config.url).hostname === '127.0.0.1') return realRequest(config);
    const reply = (data, headers) => ({ data, headers, status: 200, statusText: 'OK', config, request: {} });
    //"where do people sign in?", asked about Steam itself and then about the person who signed in
    if (['https://steamcommunity.com/openid', `https://steamcommunity.com/openid/id/${STEAM_ID}`].includes(config.url)) {
        const type = config.url.includes('/id/') ? 'signon' : 'server';
        return reply(`<?xml version="1.0"?><xrds:XRDS xmlns:xrds="xri://$xrds" xmlns="xri://$xrd*($v*2.0)"><XRD><Service>
            <Type>http://specs.openid.net/auth/2.0/${type}</Type><URI>${LOGIN}</URI></Service></XRD></xrds:XRDS>`,
            { 'content-type': 'application/xrds+xml' });
    }
    //"did you really sign this reply?"
    if (config.url === LOGIN) {
        const genuine = String(config.data).includes('signed-by-fake-steam');
        return reply(`ns:http://specs.openid.net/auth/2.0\nis_valid:${genuine}\n`, { 'content-type': 'text/plain' });
    }
    throw new Error(`The fake Steam got an unexpected request: ${config.url}`);
};

//"what is this person's name and picture?"
http.get = (options, callback) => {
    if (!String(options.host ?? options.hostname).endsWith('api.steampowered.com')) throw new Error('Unexpected request');
    const response = Object.assign(new EventEmitter(), { statusCode: 200, headers: {}, setEncoding() {} });
    setImmediate(() => {
        callback(response);
        response.emit('data', JSON.stringify({ response: { players: [{
            steamid: STEAM_ID,
            personaname: 'Fake Steam User',
            avatarfull: 'https://avatars.steamstatic.com/fake_full.jpg',
            profileurl: `https://steamcommunity.com/profiles/${STEAM_ID}/`,
        }] } }));
        response.emit('end');
    });
    return new EventEmitter();
};

//the address Steam sends the browser back to after someone signs in
export function returnPath(baseUrl, { signature = 'signed-by-fake-steam', signedAt = new Date() } = {}) {
    const identity = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
    return '/auth/steam/return?' + new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0',
        'openid.mode': 'id_res',
        'openid.op_endpoint': LOGIN,
        'openid.claimed_id': identity,
        'openid.identity': identity,
        'openid.return_to': `${baseUrl}/auth/steam/return`,
        'openid.response_nonce': `${signedAt.toISOString().slice(0, 19)}Z${Math.random()}`,
        'openid.assoc_handle': '1234567890',
        'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
        'openid.sig': signature,
    });
}
