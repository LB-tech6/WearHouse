import querystring from 'node:querystring';

//Steam sends people back to us with a reply in the address, and the login library sends requests to addresses it
//finds in there before it knows whether the reply is real. Anyone can type a reply, so without these checks they
//could make this server call any address they like, such as something else on the home network.

const NOT_FROM_STEAM = '/?login=failed';
const PERSON = /^https:\/\/steamcommunity\.com\/openid\/id\/\d{17}$/;

function isFromSteam(reply, returnURL) {
    return Object.values(reply).every(value => typeof value === 'string') //an array means it was sent more than once
        && reply['openid.mode'] === 'id_res' //without this the library starts a new login instead of reading a reply
        && reply['openid.ns'] === 'http://specs.openid.net/auth/2.0'
        && reply['openid.op_endpoint'] === 'https://steamcommunity.com/openid/login'
        && PERSON.test(reply['openid.claimed_id'])
        && reply['openid.identity'] === reply['openid.claimed_id']
        && reply['openid.return_to'] === returnURL;
}

//Express and the login library each read the address in their own way, so this makes sure both see the same thing
function replaceQuery(req, query) {
    const text = querystring.stringify(query);
    req.query = query;
    req.url = req.path + (text && `?${text}`);
}

//Goes in front of passport on the page Steam sends people back to. This only checks that the reply points at Steam:
//whether Steam really sent it is still for passport to find out, by asking Steam.
export function onlySteamReplies(returnURL) {
    return (req, res, next) => {
        const [, text = ''] = req.url.split(/\?(.*)/s);
        const reply = { ...querystring.parse(text) };
        if (!isFromSteam(reply, returnURL)) return res.redirect(NOT_FROM_STEAM);
        replaceQuery(req, reply);
        next();
    };
}

//Goes in front of passport on the sign-in link. The library would take the address to sign in with from
//?openid_identifier=, and would read a reply here too, so it never gets to see anything added to the link.
export function ignoreQuery(req, res, next) {
    replaceQuery(req, {});
    next();
}
