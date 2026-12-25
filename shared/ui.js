// Shared by the popup and the settings page.
(() => {
    const ICONS = {
        shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
        lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
        names: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
        previews: '<path d="M4 6h16M4 12h10M4 18h7"/>',
        messages: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
        media: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
        avatars: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M6.2 18.4a7 7 0 0 1 11.6 0"/>',
        typing: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 15h10"/>',
        screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
        eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
        eyeOff: '<path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a19.8 19.8 0 0 1 5.1-5.9M9.9 4.2A10.4 10.4 0 0 1 12 4c7 0 11 8 11 8a19.7 19.7 0 0 1-2.2 3.2M1 1l22 22"/>',
        blur: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 8h8M12 13h9M12 18h6"/>',
        tab: '<path d="M3 20V6a2 2 0 0 1 2-2h5l2 4h7a2 2 0 0 1 2 2v10z"/>',
        window: '<path d="M15 3h6v6M21 3l-8 8M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/>',
        clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
        key: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M8 14h8"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
        moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
        globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/>',
        info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
        send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>',
        snow: '<path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 3.5 12 6l3-2.5M9 20.5 12 18l3 2.5M3.5 11 7 9.3 6.5 5.500M20.5 13 17 14.700l.5 3.800M20.5 11 17 9.300l.5-3.800M3.5 13 7 14.700l-.5 3.8"/>',
        sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    };
    const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

    let lang = "en";
    const t = (key, vars = {}) => {
        const text = WPPStrings[lang][key] ?? WPPStrings.en[key] ?? key;
        return text.replace(/\{(\w+)\}/g, (_, k) => (typeof vars[k] === "number" ? vars[k].toLocaleString(lang) : vars[k] ?? ""));
    };
    function translate(setting) {
        lang = setting === "auto" ? (navigator.language.startsWith("bn") ? "bn" : "en") : setting;
        document.documentElement.lang = lang;
        document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
        document.querySelectorAll("[data-t-label]").forEach((el) => {
            el.title = t(el.dataset.tLabel);
            el.setAttribute("aria-label", t(el.dataset.tLabel));
        });
    }

    let toastTimer;
    function toast(key, isError = false) {
        const el = document.getElementById("toast");
        el.textContent = t(key);
        el.className = `toast show${isError ? " error" : ""}`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.className = "toast"; }, isError ? 5000 : 1600);
    }

    // Saves a change. The caller redraws from real stored values either way.
    async function save(change, onFail) {
        try { return await WPPSettings.update(change); }
        catch { toast("saveError", true); onFail?.(); return null; }
    }

    // Decoration only: behind the content, never clickable, hidden from readers.
    function snow(host, on, count) {
        const old = host.querySelector(":scope > .snow");
        if (!on) return old?.remove();
        if (old) return;
        const layer = document.createElement("div");
        layer.className = "snow";
        layer.setAttribute("aria-hidden", "true");
        const between = (a, b) => a + Math.random() * (b - a);
        for (let i = 0; i < count; i++) {
            const flake = document.createElement("i");
            const time = between(7, 15), size = between(3, 7);
            flake.style.cssText = `left:${between(0, 100)}%;width:${size}px;height:${size}px;opacity:${between(0.45, 0.95)};--drift:${between(-26, 26)}px;animation-duration:${time}s;animation-delay:-${between(0, time)}s`;
            layer.append(flake);
        }
        host.prepend(layer);
    }

    document.querySelectorAll("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));

    globalThis.WPPUI = { icon, snow, t, translate, toast, save, lang: () => lang, $: (id) => document.getElementById(id) };
})();
