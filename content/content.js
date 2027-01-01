// Sets flags on <html>; mask.css does the masking, so new content is masked in
// the same frame it appears. Text is never read out, stored, logged or sent.
(() => {
    if (globalThis.__wppRunning) return;
    globalThis.__wppRunning = true;

    const { load, onChange, validate, effective, isPaused } = WPPSettings;
    const SEL = WPPSelectors;
    const root = document.documentElement;
    const VERSION = chrome.runtime.getManifest().version;
    const LAYOUT_TIMEOUT = 20000;
    const GRACE = 10000;        // time for a new copy to take over after an update
    const CHECK_LIMIT = 1000;   // items per region in one live check

    let settings = validate({});   // defaults mask everything
    let eff = effective(settings);
    let storageError = false;
    let away = false, holding = false, layout = "", stopped = false;
    let lastStatus = "", checkTimer = 0, pauseTimer = 0, idleTimer = 0;
    let layoutSince = Date.now();
    const cleanups = [];

    const alive = () => {
        try { return !stopped && !!chrome.runtime?.id; } catch { return false; }
    };
    const listen = (target, type, fn, opts) => {
        target.addEventListener(type, fn, opts);
        cleanups.push(() => target.removeEventListener(type, fn, opts));
    };

    // ---- Flags ----------------------------------------------------------
    const COVER_TEXT = {
        en: "Screen covered\nTo uncover: press your cover shortcut, or click the extension icon and choose Uncover.\nIt stays covered after a restart.",
        bn: "স্ক্রিন ঢাকা আছে\nখুলতে: কভার শর্টকাট চাপুন, অথবা এক্সটেনশন আইকনে ক্লিক করে “খুলুন” বাছুন।\nব্রাউজার আবার চালু করলেও ঢাকা থাকবে।",
    };
    function flags() {
        const bn = settings.lang === "bn" || (settings.lang === "auto" && navigator.language.startsWith("bn"));
        const on = eff.mode !== "off";
        return {
            "data-wpp-ready": "",
            "data-wpp-mode": on ? eff.mode : null,
            "data-wpp-on": on ? eff.categories.join(" ") : null,
            "data-wpp-peek": on ? eff.peek : null,
            "data-wpp-present": on && eff.presentation ? "" : null,
            "data-wpp-hold": holding ? "" : null,
            "data-wpp-fun": on && settings.lockFun ? "" : null,
            "data-wpp-layout": layout || null,
            "data-wpp-cover": eff.cover ? COVER_TEXT[bn ? "bn" : "en"] : null,
        };
    }
    function writeFlags() {
        for (const [name, value] of Object.entries(flags())) {
            if (value === null) { if (root.hasAttribute(name)) root.removeAttribute(name); }
            else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
        }
        const blur = `${eff.strength}px`;
        if (root.style.getPropertyValue("--wpp-blur") !== blur) root.style.setProperty("--wpp-blur", blur);
    }

    let scanned = "";   // empty, so content already on the page is scanned at start
    function apply() {
        const before = scanned;
        eff = effective(settings, { away });
        writeFlags();
        hideTitle();
        clearTimeout(pauseTimer);
        if (isPaused(settings)) pauseTimer = setTimeout(apply, Math.min(settings.pausedUntil - Date.now() + 50, 2 ** 31 - 1));
        scanned = eff.mode + eff.categories;
        if (before !== scanned) document.querySelectorAll(SEL.TEXT_REGIONS).forEach(coverLooseText);
        scheduleCheck(0);
    }

    // ---- Page recognition -----------------------------------------------
    // Unknown means not recognised, and mask.css then covers the page. Nothing is
    // remembered from an earlier layout. The two found elements are kept so that a
    // busy page is not searched again on every change.
    let lockEl = null, appEl = null;
    const find = (selector, records) => {
        if (!records) return document.querySelector(selector);
        for (const r of records) for (const n of r.addedNodes) {
            if (n.nodeType !== Node.ELEMENT_NODE) continue;
            const hit = n.matches(selector) ? n : n.querySelector(selector);
            if (hit?.isConnected) return hit;
        }
        return null;
    };
    function detectLayout(records) {
        if (!lockEl?.isConnected) lockEl = find(SEL.LOCK, records);
        if (!lockEl && !appEl?.isConnected) appEl = document.querySelector(SEL.APP);
        const next = lockEl ? "lock" : appEl ? "app"
            : document.querySelector(SEL.PASSWORD) ? "lock" : document.querySelector(SEL.LOGIN) ? "login" : "";
        if (next !== layout) { layout = next; layoutSince = Date.now(); writeFlags(); }
    }

    // Safety net: text in a chat that no selector recognises is masked by itself.
    const wantsLooseText = () => eff.mode === "full" || eff.categories.includes("messages");
    function coverLooseText(start) {
        if (!wantsLooseText()) return;
        const el = start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement;
        if (!el || !el.closest(SEL.TEXT_REGIONS) || el.closest(SEL.SKIP_TEXT)) return;
        if (start.nodeType === Node.TEXT_NODE) {
            if (start.data.trim()) el.setAttribute("data-wpp-auto", "");
            return;
        }
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => {
            if (n.nodeType === Node.TEXT_NODE) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            return n.matches(SEL.SKIP_TEXT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        });
        while (walker.nextNode()) walker.currentNode.parentElement.setAttribute("data-wpp-auto", "");
    }

    // Observer callbacks run before the browser paints, so nothing is delayed.
    const pageObserver = new MutationObserver((records) => {
        if (stopped) return;
        detectLayout(records);
        if (layout !== "login" && wantsLooseText()) {
            for (const r of records) {
                if (r.type === "characterData") coverLooseText(r.target);
                else r.addedNodes.forEach((n) => { if (n.nodeType === 1 || n.nodeType === 3) coverLooseText(n); });
            }
        }
        scheduleCheck(400);
    });
    const flagObserver = new MutationObserver(() => { if (!stopped) writeFlags(); });

    // ---- Tab title --------------------------------------------------------
    let realTitle = "";
    function hideTitle() {
        const el = document.querySelector("head > title");
        if (!el) return;
        if (eff.hideTitle && layout !== "login") {
            if (document.title !== "WhatsApp") { realTitle = document.title; document.title = "WhatsApp"; }
        } else if (realTitle) { document.title = realTitle; realTitle = ""; }
    }
    const titleObserver = new MutationObserver(() => { if (!stopped) hideTitle(); });

    // ---- Peek, idle and window focus --------------------------------------
    function setHold(value) {
        if (holding !== value) { holding = value; writeFlags(); }
    }
    listen(window, "keydown", (e) => {
        // Alt belongs to the browser unless holding it is how this user peeks.
        if (e.key === "Alt" && !e.ctrlKey && eff.mode !== "off" && eff.peek === "hold") { setHold(true); e.preventDefault(); }
        else if (holding && e.key !== "Tab") setHold(false);
    }, true);
    listen(window, "keyup", (e) => {
        if (e.key !== "Alt" || !holding) return;
        setHold(false);
        e.preventDefault();
    }, true);

    function setAway(value) {
        if (away !== value) { away = value; apply(); }
    }
    function resetIdle() {
        clearTimeout(idleTimer);
        if (settings.idleSeconds) idleTimer = setTimeout(() => setAway(true), settings.idleSeconds * 1000);
    }
    let lastActive = 0;
    function active() {
        const now = Date.now();
        if (!away && now - lastActive < 500) return;
        lastActive = now;
        if (away && document.hasFocus()) setAway(false);
        resetIdle();
    }
    for (const type of ["pointermove", "pointerdown", "keydown", "wheel"]) listen(window, type, active, { capture: true, passive: true });
    listen(window, "blur", () => { setHold(false); if (settings.awayOnBlur) setAway(true); });
    listen(window, "focus", active);
    listen(document, "visibilitychange", () => { if (document.hidden) setHold(false); else scheduleCheck(0); });

    // ---- Live check -------------------------------------------------------
    // Asks the browser which visible items are really hidden. Counts only.
    const onScreen = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    };
    const hides = (s) => s.display !== "contents" && (/brightness\(0\)/.test(s.filter)
        || parseFloat(/blur\(([\d.]+)px\)/.exec(s.filter)?.[1] ?? 0) >= 4
        || s.visibility === "hidden" || s.opacity === "0");

    function measure() {
        // What is known about an element: does it carry our marker, does a real
        // effect hide it, and which element is the mask around it.
        const known = new Map();
        const look = (el) => {
            let k = known.get(el);
            if (k) return k;
            const s = getComputedStyle(el), up = el.parentElement ? look(el.parentElement) : { marked: false, hidden: false, mask: null };
            const marked = s.getPropertyValue("--wpp-m").trim() === "1";
            k = { marked, hidden: up.hidden || hides(s), mask: marked ? up.mask || el : null };
            known.set(el, k);
            return k;
        };
        // An item the user is peeking at is open on purpose, so it is not counted.
        const peeked = (mask) => !!mask && (eff.peek === "hover" || eff.peek === "delay" ? mask.matches(":hover")
            : eff.peek === "hold" && holding && mask.matches(":hover, :focus-within"));

        const region = () => ({ items: 0, masked: 0, more: false });
        const list = region(), chat = region(), seen = new Set();
        const regionOf = (el) => (el.closest("#side, #pane-side") ? list : chat);
        function count(el, to = regionOf(el)) {
            if (to.more || seen.has(el) || !onScreen(el)) return;
            seen.add(el);
            const k = look(el);
            if (peeked(k.mask)) return;
            if (to.items === CHECK_LIMIT) { to.more = true; return; }
            to.items++;
            if (k.marked && k.hidden) to.masked++;
        }
        const countAll = (selector) => document.querySelectorAll(selector).forEach((el) => count(el));
        function countText(start, to, skip) {
            if (!start) return;
            const walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => {
                if (n.nodeType === Node.TEXT_NODE) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
                // Lines scrolled out of view are skipped whole, which keeps long chats cheap.
                return n.matches(skip) || (n.matches(SEL.LINE) && !onScreen(n)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
            });
            while (!to.more && walker.nextNode()) count(walker.currentNode.parentElement, to);
        }

        const listEl = document.querySelector("#pane-side"), chatEl = document.querySelector("#main");
        if (eff.mode === "full") {
            countText(listEl, list, SEL.CONTROLS);
            document.querySelectorAll(SEL.TEXT_REGIONS).forEach((el) => countText(el, chat, SEL.CONTROLS));
            countAll(SEL.PICTURES);
            countAll(SEL.TYPING);
        } else {
            const on = (c) => eff.categories.includes(c);
            if (on("names") || on("previews")) for (const row of listEl?.querySelectorAll(SEL.ROW) ?? []) {
                if (!onScreen(row)) continue;
                // A part that is missing must mean the whole row is masked.
                if (on("names")) count(row.querySelector(SEL.TITLE) ?? row, list);
                if (on("previews")) count(row.querySelector(SEL.SECONDARY) ?? row, list);
            }
            if (on("names") && chatEl) {
                const bar = chatEl.querySelector(SEL.HEADER_NAME) ?? chatEl.querySelector(SEL.HEADER_BAR);
                if (bar) count(bar, chat);
                chatEl.querySelectorAll(`${SEL.SUBTITLE}, ${SEL.AUTHOR}`).forEach((el) => count(el, chat));
            }
            if (on("messages")) countText(chatEl, chat, [SEL.CONTROLS, SEL.HEADER_BAR, ...(on("typing") ? [] : [SEL.TYPING])].join(", "));
            if (on("media")) countAll(SEL.customMedia.media.join(", "));
            if (on("avatars")) countAll(SEL.customMedia.avatars.join(", "));
            if (on("typing")) countAll(SEL.TYPING);
        }
        return { list, chat };
    }

    function status() {
        const base = { version: VERSION, mode: eff.mode, presentation: eff.presentation, away, storageError, at: Date.now(), coverage: null };
        const as = (state) => ({ ...base, state });
        if (eff.cover) return as("covered");
        if (eff.paused) return { ...as("paused"), pausedUntil: settings.pausedUntil };
        if (eff.mode === "off") return as("off");
        if (layout === "login" || layout === "lock") return as(layout);
        if (layout !== "app") return as(Date.now() - layoutSince > LAYOUT_TIMEOUT ? "unknown" : "applying");
        base.coverage = measure();
        const { list, chat } = base.coverage;
        if (list.masked < list.items || chat.masked < chat.items) return as("limited");
        if (list.more || chat.more) return as("partial");
        return as(list.items + chat.items ? "active" : "waiting");
    }

    let checkAt = 0, mustCheck = false;
    function scheduleCheck(delay) {
        if (!delay) mustCheck = true;
        const at = Date.now() + delay;
        if (checkTimer && checkAt <= at) return;   // keep the earlier one, never postpone it
        clearTimeout(checkTimer);
        checkAt = at;
        checkTimer = setTimeout(() => {
            checkTimer = 0;
            if (!alive()) return retire();
            if (document.hidden && !mustCheck) return;   // background tab: skip page noise, not setting changes
            mustCheck = false;
            report();
        }, delay);
    }
    function report() {
        const s = status();
        const key = s.state + s.presentation;
        if (s.state === "applying") setTimeout(() => scheduleCheck(0), 2000);
        if (key === lastStatus) return s;
        lastStatus = key;
        chrome.runtime.sendMessage({ type: "wpp-status", state: s.state, presentation: s.presentation }).catch(() => {});
        return s;
    }

    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (stopped || sender.id !== chrome.runtime.id || msg?.type !== "wpp-get-status") return;
        reply({ ...status(), requestId: msg.requestId });
    });

    // ---- Lifecycle ----------------------------------------------------------
    // After an update a fresh copy takes over, and masks, flags and the hidden
    // title stay for it. If none comes, the extension was removed or turned off:
    // then everything is put back. "data-wpp-ready" stays, because Chrome keeps
    // mask.css in the page and the sheet hides a page without that flag.
    let retiring = 0;
    function retire() {
        if (!stopped && !retiring) retiring = setTimeout(() => shutdown(true), GRACE);
    }
    function shutdown(gone = false) {
        if (stopped) return;
        stopped = true;
        [pageObserver, flagObserver, titleObserver].forEach((o) => o.disconnect());
        cleanups.forEach((fn) => { try { fn(); } catch {} });
        [checkTimer, pauseTimer, idleTimer, retiring].forEach(clearTimeout);
        if (!gone) return;
        for (const name of Object.keys(flags())) if (name !== "data-wpp-ready") root.removeAttribute(name);
        root.style.removeProperty("--wpp-blur");
        document.querySelectorAll("[data-wpp-auto]").forEach((el) => el.removeAttribute("data-wpp-auto"));
        if (realTitle && document.title === "WhatsApp") document.title = realTitle;
    }
    document.dispatchEvent(new CustomEvent("wpp-takeover"));
    listen(document, "wpp-takeover", () => shutdown());
    const pulse = setInterval(() => { if (!alive()) retire(); }, 2000);
    cleanups.push(() => clearInterval(pulse));

    let started = false;
    function start() {
        started = true;
        // Classes left by v2.0.0 in a tab that was open during the update.
        document.querySelectorAll(".blur-item, .blur-media").forEach((el) => el.classList.remove("blur-item", "blur-media"));
        detectLayout();
        apply();
        resetIdle();
        pageObserver.observe(root, { childList: true, subtree: true, characterData: true });
        flagObserver.observe(root, { attributes: true, attributeFilter: Object.keys(flags()) });
        const watchTitle = () => {
            if (!document.head) return;
            titleObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
            hideTitle();
        };
        if (document.head) watchTitle(); else listen(document, "DOMContentLoaded", watchTitle, { once: true });
    }

    // A change that arrives during the first read is newer than that read.
    let newer = false;
    cleanups.push(onChange((next) => {
        newer = true;
        settings = next;
        storageError = false;
        if (!settings.awayOnBlur && !settings.idleSeconds) away = false;
        if (!started) return;
        apply();
        resetIdle();
    }));
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500));
    const loading = load().then((s) => {
        if (newer) return;
        settings = s;
        storageError = false;
        if (started) { apply(); resetIdle(); }
    });
    Promise.race([loading, timeout]).catch(() => { storageError = !newer; }).then(start);
    loading.catch(() => {});
})();
