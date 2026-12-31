import { rateLimit } from 'express-rate-limit';

//How many requests one visitor can make. Counted per IP address, which is only right because index.js sets
//'trust proxy' - otherwise everyone coming through the Cloudflare Tunnel would share one count.
function limitTo(limit, minutes) {
    return rateLimit({
        windowMs: minutes * 60 * 1000,
        limit,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Too many requests, please try again in a few minutes' },
    });
}

//a page makes about three of these at most, so this is far more than anyone can click through
export const apiLimit = limitTo(300, 1);

//signing in takes two requests and signing out takes one. Lower because each one makes the server call Steam
export const authLimit = limitTo(60, 15);
