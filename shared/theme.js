// Runs in <head> so the page never flashes the wrong theme. The setting lives in
// chrome.storage; localStorage only holds a copy that can be read without waiting.
(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    let choice = "system";
    try { choice = localStorage.getItem("wpp-theme") || "system"; } catch {}
    const paint = () => {
        document.documentElement.dataset.theme = choice === "dark" || (choice !== "light" && dark.matches) ? "dark" : "light";
    };
    dark.addEventListener("change", paint);
    paint();
    globalThis.WPPTheme = {
        set(next) {
            choice = next;
            try { localStorage.setItem("wpp-theme", next); } catch {}
            paint();
        },
    };
})();
