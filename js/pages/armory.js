import { getMe } from '../api/auth.js';

//What visitors see. The model itself is private: /armory only sends it to my own Steam account (server/armory.js)
export function renderArmory() {
    document.getElementById('app').innerHTML = `
        <main class="main">
            <article class="armory">
                <span class="page-badge">Private model</span>
                <h1>Armory price model</h1>
                <p class="armory-intro">
                    Collections in CS2's Armory leave when Valve decides, and prices jump when it announces which ones.
                    I built a model that forecasts what those skins do next and when to sell them.
                </p>

                <h2>What it does</h2>
                <ul>
                    <li>Forecasts 58 skins in every wear, up to the removal, 30 days after it and 90 days after it</li>
                    <li>Gives each forecast a chance and a likely price range, and says so when it's a coin flip</li>
                    <li>Estimates the chance of a second price spike after a collection leaves</li>
                    <li>Works out whether to sell before the removal or hold past it</li>
                </ul>

                <h2>How it works</h2>
                <ul>
                    <li>Learns from two years of daily sale prices and CS2's player count</li>
                    <li>Compares today's market with past removals</li>
                    <li>Is tested only on weeks it hadn't seen, and scored against the simplest guess, so a falling market can't make it look good</li>
                    <li>Gets new prices, reruns and rebuilds its charts with one command</li>
                </ul>

                <h2>Built with</h2>
                <p>Python, pandas, NumPy and SciPy for the model, D3 for the charts and pytest for the tests.</p>

                <p class="armory-note">I use it for my own trading, so the forecasts and the code aren't public.</p>
            </article>
        </main>
    `;

    //"owner" only saves me a click. The server checks again before it sends anything. replace, so that going back
    //from the model doesn't land here and get sent straight to it again
    getMe().then(user => {
        if (user?.owner && window.location.hash === '#/armory') window.location.replace('/armory');
    });
}
