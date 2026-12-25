// Sets flags on <html>; mask.css does the masking, so new content is masked in
// the same frame it appears. Text is never read out, stored, logged or sent.
(() => {
    if (globalThis.__wppRunning) return;
    globalThis.__wppRunning = true;

    const { load, update, onChange, validate, effective, isPaused } = WPPSettings;
    const SEL = WPPSelectors;
    const root = document.documentElement;
    const VERSION = chrome.runtime.getManifest().version;
    const LAYOUT_TIMEOUT = 20000;

    let settings = validate({});   // defaults mask everything
    let eff = effective(settings);
    let storageError = false;
    let away = false, holding = false, layout = "", stopped = false;
    let lastStatus = "", checkTimer = 0, pauseTimer = 0, idleTimer = 0;
    const startedAt = Date.now();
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
        en: "Screen covered\nUse your cover shortcut or the extension button to uncover",
        bn: "স্ক্রিন ঢাকা আছে\nখুলতে শর্টকাট বা এক্সটেনশন বাটন ব্যবহার করুন",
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
    function detectLayout() {
        const next = document.querySelector(SEL.APP) ? "app" : document.querySelector(SEL.LOCK) ? "lock" : document.querySelector(SEL.LOGIN) ? "login" : layout;
        if (next !== layout) { layout = next; writeFlags(); }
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
        detectLayout();
        if (layout === "app" && wantsLooseText()) {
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
        if (e.key === "Alt" && !e.ctrlKey && eff.mode !== "off" && eff.peek !== "never") { setHold(true); e.preventDefault(); }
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
    // Asks the browser which visible items really carry the mask. Counts only.
    const isMasked = (el) => getComputedStyle(el).getPropertyValue("--wpp-m").trim() === "1";
    const onScreen = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    };
    function countText(region) {
        const result = { items: 0, masked: 0 };
        const walker = document.createTreeWalker(region, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => {
            if (n.nodeType === Node.TEXT_NODE) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            return n.matches("button, svg, nav, script, style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        });
        for (let seen = 0; seen < 1500 && result.items < 300 && walker.nextNode(); seen++) {
            const el = walker.currentNode.parentElement;
            if (!onScreen(el)) continue;
            result.items++;
            if (isMasked(el)) result.masked++;
        }
        return result;
    }
    function countParts(boxes) {
        const result = { items: 0, masked: 0 };
        for (const box of [...boxes].filter(onScreen).slice(0, 60)) {
            if (!box.textContent.trim()) continue;
            result.items++;
            if (isMasked(box) || [...box.querySelectorAll("*")].some(isMasked)) result.masked++;
        }
        return result;
    }
    function measure() {
        const list = document.querySelector("#pane-side"), chat = document.querySelector("#main");
        const none = { items: 0, masked: 0 };
        if (eff.mode === "full") return { list: list ? countText(list) : none, chat: chat ? countText(chat) : none };
        const has = (c) => eff.categories.includes(c);
        return {
            list: list && (has("names") || has("previews")) ? countParts(list.querySelectorAll(SEL.ROW)) : none,
            chat: chat && has("messages") ? countText(chat.querySelector(SEL.MSG_ROW)?.parentElement || chat) : none,
        };
    }

    function status() {
        const base = { version: VERSION, mode: eff.mode, presentation: eff.presentation, away, storageError, at: Date.now(), coverage: null };
        const as = (state) => ({ ...base, state });
        if (eff.cover) return as("covered");
        if (eff.paused) return { ...as("paused"), pausedUntil: settings.pausedUntil };
        if (eff.mode === "off") return as("off");
        if (layout === "login" || layout === "lock") return as(layout);
        if (layout !== "app") return as(Date.now() - startedAt > LAYOUT_TIMEOUT ? "unknown" : "applying");
        base.coverage = measure();
        const { list, chat } = base.coverage;
        if (list.masked < list.items || chat.masked < chat.items) return as("limited");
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
            if (!alive()) return shutdown();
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
    // After an extension update a fresh copy takes over; masks stay on meanwhile.
    function shutdown() {
        if (stopped) return;
        stopped = true;
        [pageObserver, flagObserver, titleObserver].forEach((o) => o.disconnect());
        cleanups.forEach((fn) => fn());
        [checkTimer, pauseTimer, idleTimer].forEach(clearTimeout);
    }
    document.dispatchEvent(new CustomEvent("wpp-takeover"));
    listen(document, "wpp-takeover", shutdown);

    function start(loaded) {
        if (loaded) settings = loaded;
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
        cleanups.push(onChange((next) => {
            settings = next;
            storageError = false;
            if (!settings.awayOnBlur && !settings.idleSeconds) away = false;
            apply();
            resetIdle();
        }));
    }

    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500));
    const loading = load();
    Promise.race([loading, timeout]).then(start, () => {
        storageError = true;
        start(null);
        loading.then((s) => { settings = s; storageError = false; apply(); }, () => {});
    });
})();
