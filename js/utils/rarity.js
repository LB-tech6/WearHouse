//The colour behind an item, set as --rarity for the CSS to turn into a soft glow and a thin line. Highlights have
//no rarity, so they get the site's purple. Only a plain #rrggbb gets through, so this is safe inside style="".
export function rarityStyle(color) {
    return `--rarity: ${/^#[0-9a-f]{6}$/i.test(color) ? color : '#a855f7'}`;
}
