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
        '[data-testid="cell-frame-container"]',   // [code]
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
    ];

    const QUOTED = '[data-testid="quoted-message"]';           // [code]
    const TEXT = ["span[title]", ".selectable-text", ".copyable-text", QUOTED]; // [code]
    const PICTURE = "img:not(.emoji, [data-emoji], [data-testid*='emoji'] *, [data-testid*='emoji'])";
    const MOVING = [PICTURE, "video"];
    const PAINTED = "[style*='background-image']:not(:has(span, p, button))";

    // Never treat these as private text.
    const CONTROLS = ["button", "nav", '[role="menu"]', '[role="tablist"]', '[role="tooltip"]'];

    const BOXES = [ROW, BUBBLE, HEADER].flat();
    const lineWithoutBubble = `${any(MSG_ROW)}:not(:has(${BUBBLE}))${outside(MSG_ROW)}`;
    const headerUnknown = `${HEADER_BAR}:not(:has([data-testid="conversation-info-header"]))`;
    const listUnknown = '#pane-side:not(:has([data-testid^="list-item-"], [data-testid="cell-frame-container"], [role="row"], [role="listitem"]))';
    const looseText = `${any(TEXT)}${outside(BOXES, MSG_ROW, TYPING, CONTROLS, TEXT)}`;
    const besideBubble = `${any(MSG_ROW)}:has(${BUBBLE}) ${any(MOVING)}${outside(BUBBLE)}`;
    const AUTO = `[data-wpp-auto]${outside(BOXES)}`;

    // Everything on: mask whole rows and bubbles, so few selectors must be right.
    const full = [
        outermost(ROW), outermost(BUBBLE), lineWithoutBubble,
        HEADER, headerUnknown, listUnknown,
        looseText, outermost(TYPING), AUTO,
    ];
    const fullMedia = [
        `${any(MOVING)}${outside(BOXES, MSG_ROW, headerUnknown, listUnknown)}`,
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
        typing: [outermost(TYPING)],
    };
    const customMedia = {
        media: [
            `${BUBBLE} ${any(MOVING, "canvas", PAINTED)}`,
            `${any(MOVING)}${outside(BOXES, MSG_ROW, HEADER_BAR)}`,
            `[data-testid="drawer-right"] ${PAINTED}${outside(BOXES)}`,
        ],
        avatars: [`${any(ROW)} ${any(MOVING)}`, `${HEADER_BAR} ${any(MOVING)}`, besideBubble],
    };

    globalThis.WPPSelectors = {
        full, fullMedia, custom, customMedia,
        ROW: outermost(ROW),
        BUBBLE,
        MSG_ROW: any(MSG_ROW),
        SKIP_TEXT: [...BOXES, ...TYPING, ...CONTROLS, HEADER_BAR, ...TEXT, "footer", "svg", "script", "style"].join(", "),
        TEXT_REGIONS: '#main, [data-testid="drawer-right"]',
        // Signed-in app, or the public sign-in page (nothing private there).
        APP: '#pane-side, #main, #side, [data-testid^="navbar-item"]',
        LOGIN: '[data-ref], [data-testid="link-device-qr-code"], [data-testid^="link_device"]',
    };
})();
