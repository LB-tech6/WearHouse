//The address of every kind of page, so cards and menus can be real links.
//Names are encoded, which leaves ' as it is, so still put these through escapeHtml in a template.
export const weaponLink = weapon => `#/explore/${encodeURIComponent(weapon)}`;
export const crateLink = name => `#/explore/crate/${encodeURIComponent(name)}`; //cases, collections, capsules, packages
export const goldsLink = name => `${crateLink(name)}/golds`;
export const collectibleTypeLink = slug => `#/explore/collectible/${slug}`;
export const skinLink = (defIndex, paintIndex) => `#/skin/${defIndex}-${paintIndex}`;
export const stickerLink = id => `#/sticker/${encodeURIComponent(id)}`;
export const collectibleLink = (slug, id) => `#/collectible/${slug}/${encodeURIComponent(id)}`;

//a normal click, not one that opens a new tab or window
export const isPlainClick = e => !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
