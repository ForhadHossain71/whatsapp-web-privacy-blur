// Generates content/mask.css from content/selectors.js.
// `node tools/build.mjs` writes it, `--check` only verifies it is current.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const path = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const ctx = vm.createContext({});
vm.runInContext(readFileSync(path("content/selectors.js"), "utf8"), ctx);
const S = ctx.WPPSelectors;

// Peek modes and Presentation Mode only change variables, so each selector needs
// few rules and turning masking on stays fast in long chats.
//
// Solid mask (Presentation Mode): an opaque background fills the box, then the
// filter turns every pixel into the same grey. Nothing inside keeps a shape, and
// clicks still work.
function rules(scope, selectors, kind, { input = false } = {}) {
    const each = (prefix, suffix = "") => selectors.map((s) => `${prefix} ${s}${suffix}`).join(",\n");
    const root = `html[data-wpp-layout]:not([data-wpp-layout="login"])${scope}`;
    const select = input ? "" : " --wpp-select: none; user-select: var(--wpp-select) !important;";
    const selectPeek = input ? "" : " --wpp-select: var(--wpp-peek-select);";
    return `
${each(root)} { --wpp-m: 1;${select} filter: var(--wpp-${kind}) !important; transition: none !important; }
${each(root, ":hover")} {${selectPeek} filter: var(--wpp-peek-${kind}) !important; transition: var(--wpp-peek-move) !important; }
${each(`${root}[data-wpp-hold]`, ":focus-within")} { filter: none !important; }
${each(`${root}[data-wpp-present]:not([data-wpp-hold])`)},
${each(`${root}[data-wpp-present][data-wpp-hold]`, ":not(:hover, :focus-within)")} { background: #000 !important; clip-path: inset(0 round 6px) !important; }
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
    --wpp-peek-select: none;
}
html[data-wpp-present] { --wpp-text: brightness(0) invert(.55); --wpp-media: brightness(0) invert(.55); }
html:is([data-wpp-peek="hover"], [data-wpp-peek="delay"], [data-wpp-hold]) { --wpp-peek-text: none; --wpp-peek-media: none; --wpp-peek-select: text; }
html[data-wpp-peek="hover"] { --wpp-peek-move: filter .12s ease; }
html[data-wpp-peek="delay"]:not([data-wpp-hold]) { --wpp-peek-move: filter .12s ease .6s; }

/* WhatsApp makes message text selectable by itself. Inside a mask it is not. */
html[data-wpp-mode] :is(.selectable-text, .copyable-text) { user-select: var(--wpp-select, text) !important; }

/* Until settings are read, show nothing. content.js always ends this. */
html:not([data-wpp-ready]) body { visibility: hidden !important; }

/* Stay covered until the page is recognised, and whenever it no longer is. */
html[data-wpp-mode]:not([data-wpp-layout]) body { filter: blur(24px) !important; user-select: none !important; }
html[data-wpp-mode][data-wpp-present]:not([data-wpp-layout]) body { background: #000 !important; filter: brightness(0) invert(.55) !important; }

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

/* Browser tooltips would show the full name over a masked one. With plain hover
   the name is already visible by then. */
html[data-wpp-mode]:is([data-wpp-present], :not([data-wpp-peek="hover"])):not([data-wpp-hold]) #app span[title] { pointer-events: none !important; }
`;
css += rules('[data-wpp-mode="full"]', S.full, "text");
css += rules('[data-wpp-mode="full"]', S.fullMedia, "media");
css += rules('[data-wpp-on~="typing"]', S.typing, "text", { input: true });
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

css += `
/* App lock page. The nickname has no peek, and its tooltip is off too. */
${S.lockName.map((s) => `html[data-wpp-on~="names"] ${s}`).join(",\n")} {
    filter: blur(max(9px, var(--wpp-blur))) !important;
    pointer-events: none !important;
    user-select: none !important;
}
@media (prefers-reduced-motion: no-preference) {
    html[data-wpp-fun] ${S.lockPicture} { position: relative; animation: wpp-play 9s ease-in-out infinite; }
    html[data-wpp-fun] ${S.lockPicture}::after {
        content: "";
        position: absolute;
        inset: -7px;
        border: 3px dashed #7c5cf0;
        border-radius: 50%;
        pointer-events: none;
        animation: wpp-ring 12s linear infinite;
    }
}
@keyframes wpp-ring { to { transform: rotate(360deg); } }
@keyframes wpp-play {
    0%, 100% { transform: none; }
    6% { transform: translateY(-16px) scale(.96, 1.06); }
    11% { transform: translateY(0) scale(1.12, .88); }
    15% { transform: translateY(-6px) scale(.98, 1.03); }
    19%, 30% { transform: none; }
    34% { transform: rotate(-14deg); }
    38% { transform: rotate(12deg); }
    42% { transform: rotate(-9deg); }
    46% { transform: rotate(6deg); }
    50%, 62% { transform: none; }
    74% { transform: perspective(500px) rotateY(360deg); }
    74.01%, 84% { transform: none; }
    88% { transform: scale(1.12); }
    92% { transform: scale(.97); }
    95% { transform: scale(1.05); }
}
`;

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
