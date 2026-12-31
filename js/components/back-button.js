//Wires up the "← Back" button on the explore and detail pages. This is a normal listener instead of an onclick
//attribute because text put inside an onclick can break out and run as code, and because the site's Content
//Security Policy blocks inline handlers.
//
//It listens on the page's outer element, not on the button: the detail pages replace their HTML once their data
//arrives, and a listener on the button itself would disappear along with the old button.
export function attachBackButton(page, goBack = () => window.history.back()) {
    page?.addEventListener('click', e => {
        if (e.target.closest('.explore-back')) goBack();
    });
}
