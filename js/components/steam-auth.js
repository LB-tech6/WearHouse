import { getMe, logout } from '../api/auth.js';
import { escapeHtml } from '../utils/escape.js';

//Swaps the header's static "Sign in through Steam" box for the signed-in profile once /api/me
//comes back. The signed-out markup is a plain link in index.html, so it renders immediately rather
//than flashing empty while the request is in flight.
export async function initSteamAuth() {
    const box = document.querySelector('.steam-box');
    if (!box) return;

    const user = await getMe();
    if (!user) return; //signed out - leave the existing markup as-is

    box.removeAttribute('href'); //it's not a link any more, just the name and a button
    box.removeAttribute('aria-label');
    box.dataset.signedIn = 'true';
    box.innerHTML = `
        ${user.avatar ? `<img class="steam-avatar" src="${escapeHtml(user.avatar)}" alt="">` : ''}
        <span class="steam-user"></span>
        <button class="btn steam-logout" type="button" title="Sign out">Sign out</button>
    `;
    //textContent, not interpolated into the innerHTML above - Steam display names are chosen by
    //the user, so a name like <img src=x onerror=...> would otherwise run as markup
    box.querySelector('.steam-user').textContent = user.display_name ?? 'Signed in';

    box.querySelector('.steam-logout')?.addEventListener('click', logout);
}
