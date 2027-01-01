const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

//Makes a value safe to drop into an innerHTML template, either as text or inside a quoted attribute.
//Use it on anything that isn't written out in the source: text from the URL, catalog data, API responses.
export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ENTITIES[c]);
}

//Item descriptions come with formatting from the game files, so escaping them completely would print the
//tags as text. This escapes everything first, then puts back only the exact tags the catalog uses:
//<b>, <i>, <br> and <span style='color:#rrggbb;'>. Anything else stays as harmless visible text.
//
//The files also write a new line as \n and a quote as \", and often put several new lines in a row.
export function descriptionHtml(text) {
    return escapeHtml(text)
        .replace(/\\n/g, '<br>')
        .replace(/\\(&quot;|&#39;)/g, '$1')
        .replace(/&lt;(\/?[bi])&gt;/g, '<$1>')
        .replace(/&lt;br\/?&gt;/g, '<br>')
        .replace(/\s*<br>\s*<br>(\s*<br>)*\s*/g, '<br><br>') //one empty line at most
        .replace(/&lt;span style=&#39;color:(#[0-9a-f]{6});&#39;&gt;/gi, '<span style="color:$1">')
        .replace(/&lt;\/span&gt;/g, '</span>')
        .replace(/&amp;(lt|gt|amp);/g, '&$1;'); //already escaped in the catalog, so don't escape it twice
}
