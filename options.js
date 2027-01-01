const { CATEGORIES, watch, isWinter, validate } = WPPSettings;
const { $, t, icon, translate, save, toast, snow } = WPPUI;

let settings = validate({});

// ---- Rows are built from one list, so labels and behaviour cannot drift ------
const ACCENT = "var(--accent-text)";
const row = ({ id, iconName = id, label = id, color = ACCENT, desc = `${label}Desc`, control }) => `
    <div class="row" id="row-${id}">
        <div class="row-info">
            <div class="row-icon" style="--c:${color}">${icon(iconName)}</div>
            <div>
                <div class="row-label" id="l-${id}" data-t="${label}"></div>
                ${desc ? `<div class="row-desc" id="d-${id}" data-t="${desc}"></div>` : ""}
            </div>
        </div>
        ${control}
    </div>`;
const named = (id, desc = true) => `aria-labelledby="l-${id}"${desc ? ` aria-describedby="d-${id}"` : ""}`;
const toggle = (id, opts = {}) => row({ id, ...opts, control: `<span class="switch"><input type="checkbox" role="switch" id="${id}" ${named(id)}><span class="slider"></span></span>` });
const select = (id, values, prefix, opts = {}) => row({
    id, ...opts,
    control: `<select id="${id}" ${named(id, opts.desc !== null)}>${values.map((v) => `<option value="${v}" data-t="${prefix}_${v}"></option>`).join("")}</select>`,
});
const section = (title, body) => `<section class="group"><h2 class="section-label" data-t="${title}"></h2><div class="card">${body}</div></section>`;

$("sections").innerHTML =
    section("sec_masking",
        toggle("enabled", { iconName: "shield", label: "masking" }) +
        toggle("presentation", { iconName: "screen" }) +
        toggle("everything", { iconName: "lock" }) +
        `<div class="note" id="fullHint" data-t="fullHint"></div>` +
        CATEGORIES.map((c) => toggle(c, { color: `var(--c-${c})` })).join("")) +
    section("sec_look",
        select("peek", ["hover", "delay", "hold", "never"], "peek", { iconName: "eye" }) +
        row({ id: "strength", iconName: "blur", control: `<input type="range" id="strength" min="6" max="24" step="1" ${named("strength")}>` }) +
        toggle("hideTitle", { iconName: "tab" }) +
        `<div class="demo" id="demo"><div class="demo-title" data-t="demo"></div><b data-t="demoName"></b><span data-t="demoMsg1"></span><span data-t="demoMsg2"></span></div>`) +
    section("sec_auto",
        toggle("awayOnBlur", { iconName: "window" }) +
        select("idleSeconds", [0, 30, 60, 300, 900], "idle", { iconName: "clock", label: "idle" })) +
    section("sec_shortcuts",
        [["toggle-masking", "sc_toggle"], ["toggle-presentation", "sc_present"], ["toggle-cover", "sc_cover"]]
            .map(([id, label]) => row({ id, iconName: "key", label, desc: null, control: `<kbd id="${id}"></kbd>` })).join("") +
        `<div class="foot-row"><button type="button" class="small-btn" id="shortcutsBtn" data-t="changeShortcuts"></button></div>`) +
    section("sec_app",
        select("theme", ["system", "light", "dark"], "theme", { iconName: "sun", desc: null }) +
        row({
            id: "lang", iconName: "globe", desc: null,
            control: `<select id="lang" ${named("lang", false)}><option value="auto" data-t="lang_auto"></option><option value="en" lang="en">English</option><option value="bn" lang="bn">বাংলা</option></select>`,
        }) +
        toggle("lockFun", { iconName: "avatars" }) +
        select("winter", ["auto", "on", "off"], "winter", { iconName: "snow" }) +
        `<div class="foot-row"><button type="button" class="small-btn" id="resetBtn" data-t="reset"></button></div>`);

$("version").textContent = chrome.runtime.getManifest().version;
$("welcomeCard").hidden = location.hash !== "#welcome";

let commands = [];
function draw() {
    WPPTheme.set(settings.theme);
    translate(settings.lang);
    snow(document.body, isWinter(settings), 46);
    const full = settings.mode === "full" || settings.presentation;
    $("everything").checked = full;
    $("everything").disabled = settings.presentation;
    $("row-everything").classList.toggle("disabled", settings.presentation);
    $("fullHint").hidden = !full || settings.presentation;
    for (const c of CATEGORIES) {
        $(c).checked = full || settings[c];
        $(c).disabled = full;
        $(`row-${c}`).classList.toggle("disabled", full);
    }
    for (const k of ["enabled", "presentation", "hideTitle", "awayOnBlur", "lockFun"]) $(k).checked = settings[k];
    for (const k of ["peek", "idleSeconds", "theme", "lang", "winter", "strength"]) $(k).value = String(settings[k]);
    $("demo").classList.toggle("masked", settings.enabled);
    $("demo").classList.toggle("solid", settings.enabled && settings.presentation);
    $("demo").dataset.peek = settings.presentation && settings.peek !== "never" ? "hold" : settings.peek;
    $("demo").style.setProperty("--demo-blur", `${settings.strength}px`);
    for (const c of commands) if ($(c.name)) $(c.name).textContent = c.shortcut || t("notSet");
}

const change = async (patch, message = "saved") => {
    const next = await save(patch, draw);
    if (next) { settings = next; draw(); toast(message); }
};

for (const k of [...CATEGORIES, "hideTitle", "awayOnBlur", "lockFun"]) $(k).addEventListener("change", (e) => change({ [k]: e.target.checked }));
$("enabled").addEventListener("change", (e) => change(e.target.checked ? { enabled: true, pausedUntil: 0 } : { enabled: false, presentation: false }));
$("presentation").addEventListener("change", (e) => change(e.target.checked ? { presentation: true, enabled: true, pausedUntil: 0 } : { presentation: false }));
$("everything").addEventListener("change", (e) => change({ mode: e.target.checked ? "full" : "custom" }));
for (const k of ["peek", "theme", "lang", "winter"]) $(k).addEventListener("change", (e) => change({ [k]: e.target.value }));
$("idleSeconds").addEventListener("change", (e) => change({ idleSeconds: Number(e.target.value) }));
$("strength").addEventListener("input", (e) => $("demo").style.setProperty("--demo-blur", `${e.target.value}px`));
$("strength").addEventListener("change", (e) => change({ strength: Number(e.target.value) }));
// A modal dialog traps focus, closes with Escape and gives focus back by itself.
$("resetBtn").addEventListener("click", () => { $("resetDialog").returnValue = ""; $("resetDialog").showModal(); });
$("resetDialog").addEventListener("close", () => { if ($("resetDialog").returnValue === "reset") change(() => validate({}), "resetDone"); });

// The preview follows the Alt key only where the real page does.
const holdDemo = (held) => $("demo").toggleAttribute("data-held", held && $("demo").dataset.peek === "hold");
window.addEventListener("keydown", (e) => { if (e.key === "Alt" && $("demo").matches(":hover")) { holdDemo(true); e.preventDefault(); } });
window.addEventListener("keyup", (e) => { if (e.key === "Alt") holdDemo(false); });
window.addEventListener("blur", () => holdDemo(false));
$("shortcutsBtn").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

const readShortcuts = async () => { commands = await chrome.commands.getAll(); draw(); };
window.addEventListener("focus", readShortcuts);
draw();
watch((s) => { settings = s; draw(); }, () => toast("s_storage", true));
readShortcuts();
