const { CATEGORIES, watch, isPaused, isWinter, actions, validate } = WPPSettings;
const { $, t, icon, translate, save, snow } = WPPUI;
const HOME = "https://web.whatsapp.com/";

let settings = validate({});
let page = { state: "checking" };
let tabId = null;

$("chips").innerHTML = CATEGORIES.map((c) => `
    <button type="button" class="chip" id="chip-${c}" style="--c:var(--c-${c})">
        ${icon(c)}<span data-t="${c}"></span><span class="chip-state"></span>
    </button>`).join("");

// ---- What this tab is really doing ------------------------------------------
let requestNo = 0;
async function askPage() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id ?? null;
    if (!tab?.url?.startsWith(HOME)) {
        const allowed = await chrome.permissions.contains({ origins: [`${HOME}*`] });
        return { state: allowed ? "elsewhere" : "noAccess" };
    }
    const requestId = ++requestNo;
    const late = new Promise((resolve) => setTimeout(resolve, 1200, null));
    const reply = await Promise.race([
        chrome.tabs.sendMessage(tabId, { type: "wpp-get-status", requestId }).catch(() => null), late,
    ]);
    const current = reply?.requestId === requestId && reply.version === chrome.runtime.getManifest().version;
    return current ? reply : { state: "reload" };
}
// Checks can overlap. Only the newest one may draw, whatever order they answer in.
let refreshNo = 0;
async function refresh() {
    const mine = ++refreshNo;
    let answer;
    try { answer = await askPage(); } catch { answer = { state: "reload" }; }
    if (mine !== refreshNo) return;
    page = answer;
    drawStatus();
}

const TONES = { active: "ok", covered: "ok", limited: "warn", partial: "warn", unknown: "warn", reload: "warn", noAccess: "warn" };
function drawStatus() {
    const { state } = page;
    let title = t(`s_${state}`), sub = t(`s_${state}Sub`);
    if (page.coverage) {
        const { list, chat } = page.coverage;
        sub = t(`s_${state}Sub`, { m: list.masked + chat.masked, n: list.items + chat.items });
        if (state === "active" && page.presentation) title = t("s_present");
    }
    if (state === "paused") sub = t("s_pausedSub", { t: new Date(page.pausedUntil).toLocaleTimeString(WPPUI.lang(), { hour: "numeric", minute: "2-digit" }) });
    // These two survive a browser restart, so say so before WhatsApp is opened.
    if (state === "elsewhere" && settings.cover) sub = t("s_elsewhereCover");
    else if (state === "elsewhere" && settings.presentation) sub = t("s_elsewherePresent");
    if (page.storageError) sub = t("s_storage");
    $("hero").dataset.tone = TONES[state] || "none";
    $("hero").dataset.state = state;
    // Only touch the live region on a real change, so it is announced once.
    if ($("statusTitle").textContent !== title) $("statusTitle").textContent = title;
    if ($("statusSub").textContent !== sub) $("statusSub").textContent = sub;

    const fix = { reload: "reload", elsewhere: "openWa", noAccess: "openExt" }[state];
    $("fixBtn").hidden = !fix;
    $("mainBtn").hidden = !!fix;
    if (fix) $("fixBtn").textContent = t(fix);
}

function draw() {
    WPPTheme.set(settings.theme);
    translate(settings.lang);
    snow($("hero"), isWinter(settings), 22);
    const paused = isPaused(settings), on = settings.enabled && !paused;
    const full = settings.mode === "full" || settings.presentation;
    $("mainBtn").textContent = t(on ? "turnOff" : "turnOn");
    $("mainBtn").classList.toggle("off", on);
    $("pauseBtn").textContent = t(paused ? "resume" : "pause");
    $("pauseBtn").disabled = !settings.enabled;
    $("pauseBtn").style.opacity = settings.enabled ? "" : "0.55";
    $("coverBtn").innerHTML = icon(settings.cover ? "eye" : "eyeOff");
    $("coverBtn").append(t(settings.cover ? "uncover" : "coverNow"));
    $("modeFull").setAttribute("aria-pressed", String(full));
    $("modeCustom").setAttribute("aria-pressed", String(!full));
    // Presentation Mode masks everything and must not change the saved choice.
    $("modeFull").disabled = $("modeCustom").disabled = settings.presentation;
    $("chips").classList.toggle("idle", !on);
    $("presentation").checked = settings.presentation && on;
    for (const c of CATEGORIES) {
        const chip = $(`chip-${c}`), active = full || settings[c];
        chip.setAttribute("aria-pressed", String(active));
        chip.disabled = full;
        chip.querySelector(".chip-state").textContent = t(!active ? "off" : on ? "on" : "chosen");
    }
    drawStatus();
}

const change = async (patch) => {
    const next = await save(patch, draw);
    if (next) { settings = next; draw(); }
    setTimeout(refresh, 120);
};

$("mainBtn").addEventListener("click", () => change(actions.toggleMasking));
$("pauseBtn").addEventListener("click", () => change((s) => (isPaused(s) ? actions.resume() : actions.pause(10)())));
$("coverBtn").addEventListener("click", () => change(actions.toggleCover));
$("presentation").addEventListener("change", () => change(actions.togglePresentation));
$("modeFull").addEventListener("click", () => change({ mode: "full" }));
$("modeCustom").addEventListener("click", () => change({ mode: "custom" }));
$("themeBtn").addEventListener("click", () => change({ theme: document.documentElement.dataset.theme === "dark" ? "light" : "dark" }));
$("openSettings").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("fixBtn").addEventListener("click", async () => {
    if (page.state === "reload") { await chrome.tabs.reload(tabId); setTimeout(refresh, 1500); }
    // The extension's own page has the site access switch. No permission is needed.
    else if (page.state === "noAccess") { chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }); window.close(); }
    else { chrome.tabs.create({ url: HOME }); window.close(); }
});
for (const c of CATEGORIES) $(`chip-${c}`).addEventListener("click", () => change((s) => ({ [c]: !s[c] })));

draw();
watch((s) => { settings = s; draw(); }, () => WPPUI.toast("s_storage", true));
refresh();
setInterval(refresh, 1500);
