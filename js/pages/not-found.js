export function renderNotFound() {
    document.getElementById('app').innerHTML = `
        <main class="main">
            <div class="page-content">
                <h1>Page not found</h1>
                <p>This link is broken or incomplete. <a href="#/">Go to the home page</a></p>
            </div>
        </main>
    `;
}
