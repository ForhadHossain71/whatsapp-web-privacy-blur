// One settings schema for the page script, popup, options page and service worker.
(() => {
    if (globalThis.WPPSettings) return;

    const KEY = "settings";
    const CATEGORIES = ["names", "previews", "messages", "media", "avatars", "typing"];

    const bool = (v) => typeof v === "boolean";
    const oneOf = (...list) => (v) => list.includes(v);
    const SCHEMA = {
        enabled: [true, bool],
        mode: ["full", oneOf("full", "custom")],
        names: [true, bool],
        previews: [true, bool],
        messages: [true, bool],
        media: [true, bool],
        avatars: [true, bool],
        typing: [true, bool],
        presentation: [false, bool],
        cover: [false, bool],
        pausedUntil: [0, (v) => Number.isFinite(v) && v >= 0],
        peek: ["hover", oneOf("hover", "delay", "hold", "never")],
        strength: [12, (v) => Number.isInteger(v) && v >= 6 && v <= 24],
        hideTitle: [true, bool],
        awayOnBlur: [false, bool],
        idleSeconds: [0, oneOf(0, 30, 60, 300, 900)],
        theme: ["system", oneOf("system", "light", "dark")],
        lang: ["auto", oneOf("auto", "en", "bn")],
        lockFun: [true, bool],
        winter: ["auto", oneOf("auto", "on", "off")],
    };

    // Missing or damaged values fall back to the default, and defaults mask.
    function validate(raw) {
        const src = raw && typeof raw === "object" ? raw : {};
        const out = {};
        for (const [key, [fallback, ok]] of Object.entries(SCHEMA)) out[key] = ok(src[key]) ? src[key] : fallback;
        return out;
    }

    // v2.0.0 kept four flags in storage.sync. Carry the user's choice over.
    function fromV2(old) {
        const keys = ["allBlur", "blurNames", "blurMessages", "blurMedia"];
        if (!old || !keys.some((k) => bool(old[k]))) return validate({});
        const custom = !!(old.blurNames || old.blurMessages || old.blurMedia);
        const picks = custom ? {
            names: !!old.blurNames,
            previews: !!old.blurMessages,
            messages: !!old.blurMessages,
            typing: !!old.blurMessages,
            media: !!old.blurMedia,
            avatars: !!old.blurMedia,
        } : {};
        return validate({ enabled: !!old.allBlur || custom, mode: old.allBlur ? "full" : custom ? "custom" : "full", ...picks });
    }

    async function load() {
        const stored = await chrome.storage.local.get(KEY);
        if (stored[KEY]) return validate(stored[KEY]);
        let old = {};
        try { old = await chrome.storage.sync.get(["allBlur", "blurNames", "blurMessages", "blurMedia"]); } catch {}
        return fromV2(old);
    }

    // Writes are queued so fast clicks never build on an old value.
    let queue = Promise.resolve();
    function update(change) {
        const job = queue.then(async () => {
            const current = await load();
            const patch = typeof change === "function" ? change(current) : change;
            const next = validate({ ...current, ...patch });
            await chrome.storage.local.set({ [KEY]: next });
            return next;
        });
        queue = job.catch(() => {});
        return job;
    }

    function onChange(fn) {
        const listener = (changes, area) => {
            if (area === "local" && changes[KEY]) fn(validate(changes[KEY].newValue));
        };
        chrome.storage.onChanged.addListener(listener);
        return () => chrome.storage.onChanged.removeListener(listener);
    }

    const isPaused = (s, now = Date.now()) => s.enabled && s.pausedUntil > now;

    // What should be masked right now.
    function effective(s, { away = false, now = Date.now() } = {}) {
        const paused = isPaused(s, now);
        const on = s.enabled && !paused;
        const presentation = on && s.presentation;
        let mode = "off";
        if (presentation || (on && s.mode === "full")) mode = "full";
        else if (on && CATEGORIES.some((c) => s[c])) mode = "custom";
        if (away && !paused) mode = "full";
        return {
            mode, paused, presentation, cover: s.cover,
            categories: mode === "full" ? [...CATEGORIES] : mode === "custom" ? CATEGORIES.filter((c) => s[c]) : [],
            peek: presentation && s.peek !== "never" ? "hold" : s.peek,
            strength: s.strength,
            hideTitle: s.hideTitle && mode !== "off",
        };
    }

    // Snow in the popup and settings page. "auto" follows the seasons: December to
    // February, or June to August in the south. The region comes from the computer's
    // time zone, so no location permission or network request is needed.
    const SOUTH = new RegExp("^(Australia|Antarctica)/|^America/(Argentina/|Buenos_Aires|Sao_Paulo|Santiago|Punta_Arenas|Coyhaique|Montevideo|Asuncion|La_Paz|Lima|Campo_Grande|Cuiaba)"
        + "|^Africa/(Johannesburg|Maseru|Mbabane|Maputo|Harare|Gaborone|Windhoek|Lusaka)|^Indian/(Antananarivo|Mauritius|Reunion)|^Pacific/(Auckland|Chatham|Noumea|Norfolk)|^Atlantic/Stanley");
    const isWinter = (s, date = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "") =>
        s.winter === "on" || (s.winter === "auto" && (SOUTH.test(zone) ? [5, 6, 7] : [11, 0, 1]).includes(date.getMonth()));

    const actions = {
        toggleMasking: (s) => (s.enabled && !isPaused(s)
            ? { enabled: false, presentation: false, pausedUntil: 0 }
            : { enabled: true, pausedUntil: 0 }),
        togglePresentation: (s) => (s.enabled && !isPaused(s) && s.presentation
            ? { presentation: false }
            : { presentation: true, enabled: true, pausedUntil: 0 }),
        toggleCover: (s) => ({ cover: !s.cover }),
        pause: (minutes) => () => ({ pausedUntil: Date.now() + minutes * 60000, presentation: false }),
    };

    globalThis.WPPSettings = { KEY, CATEGORIES, validate, fromV2, load, update, onChange, isPaused, effective, isWinter, actions };
})();
