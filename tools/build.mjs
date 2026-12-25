// Generates content/mask.css from content/selectors.js.
// `node tools/build.mjs` writes it, `--check` only verifies it is current.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const path = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const ctx = vm.createContext({});
vm.runInContext(readFileSync(path("content/selectors.js"), "utf8"), ctx);
const S = ctx.WPPSelectors;

// Solid mask: an opaque background fills the box, then every pixel becomes the
// same grey. Nothing inside keeps a shape, and clicks still work.
const BLOCK = `
    background: #000 !important;
    filter: brightness(0) invert(.55) !important;
    clip-path: inset(0 round 6px) !important;
    user-select: none !important;`;

// Peek modes only change variables, so each selector needs few rules and
// turning masking on stays fast in long chats.
function rules(scope, selectors, kind) {
    const each = (prefix, suffix = "") => selectors.map((s) => `${prefix} ${s}${suffix}`).join(",\n");
    const root = `html[data-wpp-layout="app"]${scope}`;
    const plain = `${root}:not([data-wpp-present])`;
    const solid = `${root}[data-wpp-present]:not([data-wpp-hold])`;
    const solidHeld = `${root}[data-wpp-present][data-wpp-hold]`;
    const away = ":not(:hover, :focus-within)";
    return `
${each(root)} { --wpp-m: 1; transition: none !important; }
${each(plain)} { filter: var(--wpp-${kind}) !important; }
${each(plain, ":hover")} { filter: var(--wpp-peek-${kind}) !important; transition: var(--wpp-peek-move) !important; }
${each(`${plain}[data-wpp-hold]`, ":focus-within")} { filter: none !important; }
${each(solid)},
${each(solidHeld, away)} {${BLOCK}
}
`;
}

let css = `/* GENERATED from selectors.js by tools/build.mjs. Do not edit by hand. */
html {
    --wpp-blur: 12px;
    --wpp-text: blur(var(--wpp-blur));
    --wpp-media: blur(calc(var(--wpp-blur) * 2));
    /* What hovering does. The default is: nothing. */
    --wpp-peek-text: var(--wpp-text);
    --wpp-peek-media: var(--wpp-media);
    --wpp-peek-move: none;
}
html:is([data-wpp-peek="hover"], [data-wpp-peek="delay"], [data-wpp-hold]) { --wpp-peek-text: none; --wpp-peek-media: none; }
html[data-wpp-peek="hover"] { --wpp-peek-move: filter .12s ease; }
html[data-wpp-peek="delay"]:not([data-wpp-hold]) { --wpp-peek-move: filter .12s ease .6s; }

/* Until settings are read, show nothing. content.js always ends this. */
html:not([data-wpp-ready]) body { visibility: hidden !important; }

/* Full mode: stay covered until the page is recognised. */
html[data-wpp-mode="full"]:not([data-wpp-layout]) #app { filter: blur(24px) !important; }

/* Emergency cover. */
html[data-wpp-cover] body { visibility: hidden !important; }
html[data-wpp-cover]::after {
    content: attr(data-wpp-cover);
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: grid;
    place-items: center;
    padding: 24px;
    text-align: center;
    white-space: pre-line;
    font: 600 18px/1.6 system-ui, sans-serif;
    color: #e7ecf5;
    background: #0b1020;
}

/* Browser tooltips would show the full name over a masked one. */
html[data-wpp-mode]:is([data-wpp-present], [data-wpp-peek="hold"], [data-wpp-peek="never"]):not([data-wpp-hold]) #app span[title] { pointer-events: none !important; }
`;
css += rules('[data-wpp-mode="full"]', S.full, "text");
css += rules('[data-wpp-mode="full"]', S.fullMedia, "media");
for (const [name, list] of Object.entries(S.custom)) {
    // Bubbles already hide their author.
    const scope = `[data-wpp-mode="custom"][data-wpp-on~="${name}"]`;
    if (name === "names") {
        css += rules(scope, list.filter((s) => s !== '[data-testid="author"]'), "text");
        css += rules(`${scope}:not([data-wpp-on~="messages"])`, ['[data-testid="author"]'], "text");
    } else css += rules(scope, list, "text");
}
const [inBubble, ...elsewhere] = S.customMedia.media;
css += rules('[data-wpp-mode="custom"][data-wpp-on~="media"]:not([data-wpp-on~="messages"])', [inBubble], "media");
css += rules('[data-wpp-mode="custom"][data-wpp-on~="media"]', elsewhere, "media");
css += rules('[data-wpp-mode="custom"][data-wpp-on~="avatars"]', S.customMedia.avatars, "media");

const out = path("content/mask.css");
if (process.argv.includes("--check")) {
    let now = "";
    try { now = readFileSync(out, "utf8"); } catch {}
    if (now.replace(/\r/g, "") !== css) { console.error("mask.css is out of date. Run: node tools/build.mjs"); process.exit(1); }
    console.log("mask.css is current");
} else {
    writeFileSync(out, css);
    console.log(`mask.css written (${css.length} bytes)`);
}
