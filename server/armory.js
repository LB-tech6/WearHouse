//The Armory price model is private and lives in its own repo. All this site gets from it is one finished HTML page,
//which the model rebuilds on the same computer. I get that page. Everyone else gets a description of the model.
import path from 'node:path';
import helmet from 'helmet';
import { apiLimit } from './rate-limits.js';

//The model's page has its scripts written inside it and loads its chart library from a CDN. The rest of the site
//allows neither, so these rules are only for this one page.
const dashboardPolicy = helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'unsafe-inline'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
    },
});

//"owner &&" because with no owner set, a signed-out visitor would match: undefined === undefined
export function isOwner(user) {
    const owner = process.env.OWNER_STEAM_ID?.trim();
    return Boolean(owner && user?.steam_id === owner);
}

export function setupArmory(app) {
    const dashboard = process.env.ARMORY_DASHBOARD?.trim();

    //has to come after setupAuth, which is what fills in req.user
    app.get('/armory', apiLimit, (req, res, next) => {
        res.set('Cache-Control', 'no-store'); //the same address shows different people different things
        if (!isOwner(req.user)) return res.redirect('/#/armory');
        next();
    }, dashboardPolicy, (req, res, next) => {
        const missing = () => res.status(503).type('text').send('The Armory page is not there. Check ARMORY_DASHBOARD in server/.env, then run the model.');
        if (!dashboard) return missing();

        res.sendFile(path.resolve(dashboard), { dotfiles: 'allow' }, err => {
            if (!err || res.headersSent) return; //sent, or I closed the tab halfway through
            if (err.code === 'ENOENT') return missing();
            next(err);
        });
    });
}
