import helmet from 'helmet';

//Headers that tell the browser what this site is allowed to do. The important one is the Content Security Policy:
//scripts only run if they are files served from here, so text that sneaks into a page can't run as code.
export function securityHeaders() {
    //these two make browsers insist on https, which would break the site over plain http on localhost or at home
    const https = (process.env.BASE_URL ?? '').startsWith('https://');

    return helmet({
        contentSecurityPolicy: {
            useDefaults: false,
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                scriptSrcAttr: ["'none'"], //no onclick="..." either
                styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], //cards set their colours with style="..."
                fontSrc: ["'self'", 'https://fonts.gstatic.com'],
                imgSrc: ["'self'", 'https://cdn.cs2c.app', 'https://*.steamstatic.com', 'https://raw.githubusercontent.com'],
                mediaSrc: ["'self'", 'https://cdn.steamstatic.com'],
                connectSrc: ["'self'", 'https://raw.githubusercontent.com', 'https://open.er-api.com'],
                objectSrc: ["'none'"],
                baseUri: ["'self'"],
                formAction: ["'self'"],
                frameAncestors: ["'none'"], //nobody can put the site in a frame and trick people into clicking it
                ...(https && { upgradeInsecureRequests: [] }),
            },
        },
        //includeSubDomains is off so this can't affect anything else on the same domain
        strictTransportSecurity: https && { maxAge: 365 * 24 * 60 * 60, includeSubDomains: false },
        xFrameOptions: { action: 'deny' },
        //browsers ignore this one over plain http and complain about it in the console
        crossOriginOpenerPolicy: https && { policy: 'same-origin' },
        originAgentCluster: https,
        //what browsers do by default. Helmet's own default hides where a visitor came from completely, and the
        //market links go through a redirect that may look at it
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    });
}
