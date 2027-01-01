// The only place that knows WhatsApp's page structure.
// mask.css is generated from this file: run `node tools/build.mjs` after editing.
//
// Checked against WhatsApp Web's public scripts on 2026-12-25. Every marker
// marked [code] was present there. Generated class names are deliberately unused.
(() => {
    if (globalThis.WPPSelectors) return;

    const any = (...list) => `:is(${list.flat().join(", ")})`;
    const outside = (...list) => `:not(${any(...list)} *)`;
    const outermost = (s) => `${any(s)}${outside(s)}`;

    // Chat list, search results, archived chats, member lists, forward dialog.
    const ROW = [
        '[data-testid^="list-item-"]',            // [code]
        // The "Archived" and "Locked chats" buttons are built like a chat row but name no one.
        '[data-testid="cell-frame-container"]:not([data-testid="chatlist-panel-archived-button"] *, [data-testid="locked-chats-entry-point"] *)', // [code]
        '#pane-side [role="row"]',                // [code]
        '#pane-side [role="listitem"]',
    ];
    const TITLE = '[data-testid="cell-frame-title"]';          // [code]
    const SECONDARY = '[data-testid="cell-frame-secondary"]';  // [code]

    // One message bubble, and the full-width line that holds it.
    const BUBBLE = '[data-testid="msg-container"]';            // [code]
    const MSG_ROW = ['#main [data-testid^="conv-msg-"]', '#main [role="row"]']; // [code]

    const HEADER = '#main [data-testid="conversation-info-header"]';            // [code]
    const HEADER_NAME = '[data-testid="conversation-info-header-chat-title-name"]'; // [code]
    const SUBTITLE = '[data-testid="chat-subtitle"]';          // [code]
    const HEADER_BAR = '#main :is(header, [data-testid="conversation-header"])'; // [code]

    const TYPING = [
        '[data-testid="conversation-compose-box-input"]',      // [code]
        '[data-testid="search-input"]',                        // [code]
        '[data-testid="edit-message-composer"]',               // [code]
        '[data-testid="media-caption-input-container"]',       // [code]
        '#main footer [contenteditable="true"]',
        '#side [contenteditable="true"]',
        '#side [role="textbox"]',
        '#side input:not([type="checkbox"], [type="radio"])',
    ];

    const QUOTED = '[data-testid="quoted-message"]';           // [code]
    const TEXT = ["span[title]", ".selectable-text", ".copyable-text", QUOTED]; // [code]
    const PICTURE = "img:not(.emoji, [data-emoji], [data-testid*='emoji'] *, [data-testid*='emoji'])";
    const MOVING = [PICTURE, "video"];
    const PAINTED = "[style*='background-image']:not(:has(span, p, button))";

    // Never treat these as private text.
    const CONTROLS = ["button", "nav", '[role="menu"]', '[role="tablist"]', '[role="tooltip"]'];

    // WhatsApp's own app lock page: picture, nickname, text, password. Only the
    // picture and the nickname are ever touched. [code]
    const LOCK = '[data-testid="lock-screen-landing-window"]';
    const lockName = [
        `${LOCK} main span[title]`,
        `${LOCK} main > div:not(:has(span[title])) > :nth-child(2):not(:has(input, button))`,
    ];
    const lockPicture = `${LOCK} main > div > :first-child:not(:has(input, button, span[title]))`;

    const BOXES = [ROW, BUBBLE, HEADER].flat();
    const lineWithoutBubble = `${any(MSG_ROW)}:not(:has(${BUBBLE}))${outside(MSG_ROW)}`;
    const headerUnknown = `${HEADER_BAR}:not(:has([data-testid="conversation-info-header"]))`;
    const listUnknown = '#pane-side:not(:has([data-testid^="list-item-"], [data-testid="cell-frame-container"], [role="row"], [role="listitem"]))';
    const looseText = `${any(TEXT)}${outside(BOXES, MSG_ROW, TYPING, CONTROLS, TEXT, LOCK)}`;
    const besideBubble = `${any(MSG_ROW)}:has(${BUBBLE}) ${any(MOVING)}${outside(BUBBLE)}`;
    const AUTO = `[data-wpp-auto]${outside(BOXES)}`;

    // Everything on: mask whole rows and bubbles, so few selectors must be right.
    const full = [
        outermost(ROW), outermost(BUBBLE), lineWithoutBubble,
        HEADER, headerUnknown, listUnknown,
        looseText, AUTO,
    ];
    const fullMedia = [
        `${any(MOVING)}${outside(BOXES, MSG_ROW, headerUnknown, listUnknown, LOCK)}`,
        `[data-testid="drawer-right"] ${PAINTED}${outside(BOXES)}`,
        besideBubble,
    ];

    // Picked categories. If a part inside a row is not recognised, the
    // selector ending in "Unknown" masks the whole row instead.
    const rowNameUnknown = `${outermost(ROW)}:not(:has(${TITLE}))`;
    const rowPreviewUnknown = `#pane-side ${outermost(ROW)}:not(:has(${SECONDARY}))`;
    const custom = {
        names: [
            `${any(ROW)} ${TITLE}`, rowNameUnknown,
            `${HEADER} ${any(HEADER_NAME, SUBTITLE)}`, `${HEADER}:not(:has(${HEADER_NAME}))`, headerUnknown,
            `[data-testid="author"]`,
            `[data-testid="drawer-right"] ${any("span[title]", ".selectable-text")}${outside(BOXES)}`,
            listUnknown,
        ],
        previews: [`${any(ROW)} ${SECONDARY}`, rowPreviewUnknown, listUnknown],
        messages: [
            outermost(BUBBLE), lineWithoutBubble,
            `#main ${any(TEXT)}${outside(BOXES, MSG_ROW, HEADER_BAR, TYPING, CONTROLS, TEXT)}:not(${HEADER_BAR} *)`,
            `#main ${AUTO}`,
        ],
    };
    // Inputs are masked too, but must stay selectable and editable.
    const typing = [outermost(TYPING)];
    const customMedia = {
        media: [
            `${BUBBLE} ${any(MOVING, "canvas", PAINTED)}`,
            `${any(MOVING)}${outside(BOXES, MSG_ROW, HEADER_BAR, LOCK)}`,
            `[data-testid="drawer-right"] ${PAINTED}${outside(BOXES)}`,
        ],
        avatars: [`${any(ROW)} ${any(MOVING)}`, `${HEADER_BAR} ${any(MOVING)}`, besideBubble],
    };

    globalThis.WPPSelectors = {
        full, fullMedia, custom, customMedia, typing, lockName, lockPicture,
        ROW: outermost(ROW),
        // Used by the live check.
        TITLE, SECONDARY, HEADER_BAR, HEADER_NAME, SUBTITLE,
        AUTHOR: '[data-testid="author"]',
        PICTURES: any(MOVING),
        TYPING: any(TYPING),
        CONTROLS: [...CONTROLS, "svg", "script", "style"].join(", "),
        LINE: '[role="row"], [data-testid^="list-item-"]',
        SKIP_TEXT: [...BOXES, ...TYPING, ...CONTROLS, HEADER_BAR, ...TEXT, "svg", "script", "style"].join(", "),
        TEXT_REGIONS: '#main, [data-testid="drawer-right"]',
        // WhatsApp's app lock (its password box must stay usable), the signed-in app,
        // or the public sign-in page, where nothing is private. Checked in this order.
        // A password box alone only counts when nothing of the app is there: inside
        // the app it can be a dialog over readable chats.
        APP: '#pane-side, #main, #side, [data-testid^="navbar-item"]',
        LOCK,
        PASSWORD: '#app [data-testid="password-input"], #app input[type="password"]',
        LOGIN: '[data-ref], [data-testid="link-device-qr-code"], [data-testid^="link_device"]',
    };
})();
