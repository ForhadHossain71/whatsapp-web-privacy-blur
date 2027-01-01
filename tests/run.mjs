// Loads the real extension in a real Chromium browser (Chrome unless CHROME_PATH says otherwise) and serves a made-up page at
// https://web.whatsapp.com/. No account, no network, no npm packages.
//   node tests/run.mjs            all groups: two at a time, then speed alone
//   node tests/run.mjs modes      one group: logic, leaks, modes, ui or speed
//   node tests/run.mjs ui --shots also save interface screenshots to tests/shots
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import vm from "node:vm";
import { launch, sleep } from "./cdp.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const EXT = process.env.WPP_EXT || join(here, "..");   // WPP_EXT compares another build
const HTML = readFileSync(join(here, "fixture.html"), "utf8");
const WA = "https://web.whatsapp.com/";
let passed = 0; const failures = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, actual, expected = true) {
    const ok = typeof expected === "function" ? expected(actual) : same(actual, expected);
    if (ok) passed++; else failures.push(name);
    console.log(`${ok ? "  ok  " : " FAIL "} ${name}${ok ? "" : `\n        got ${JSON.stringify(actual)}`}`);
}
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (v) return v; await sleep(40); } while (Date.now() < end); return v; };


const GROUPS = ["logic", "leaks", "modes", "ui", "speed"];
const only = process.argv.slice(2).find((a) => GROUPS.includes(a));

if (!only) {
    const run = (g) => new Promise((resolve) => {
        let text = "";
        const p = spawn(process.execPath, [fileURLToPath(import.meta.url), g, ...process.argv.slice(2)]);
        for (const io of [p.stdout, p.stderr]) io.on("data", (d) => { text += d; });
        p.on("exit", (code) => { console.log(`\n===== ${g}${text}`); resolve(code); });
    });
    const codes = await Promise.all([["logic", "leaks"], ["modes", "ui"]].map(async ([a, b]) => [await run(a), await run(b)])).then((x) => x.flat());
    codes.push(await run("speed"));   // alone, so the numbers mean something
    const bad = codes.filter(Boolean).length;
    console.log(bad ? `\n${bad} group(s) FAILED` : "\nALL GROUPS PASSED");
    process.exit(bad ? 1 : 0);
}

if (only === "logic") {
    const ctx = vm.createContext({ chrome: {} });
    vm.runInContext(readFileSync(join(EXT, "shared/settings.js"), "utf8"), ctx);
    vm.runInContext(readFileSync(join(EXT, "shared/strings.js"), "utf8"), ctx);
    const { validate, fromV2, effective, isWinter, actions } = ctx.WPPSettings;
    const d = validate({});
    check("defaults mask everything", [d.enabled, d.mode], [true, "full"]);
    check("damaged values fall back to defaults", validate({ enabled: "no", strength: 999, peek: "x", mode: null }), d);
    check("v2 master on becomes Everything", (({ enabled, mode }) => [enabled, mode])(fromV2({ allBlur: true })), [true, "full"]);
    const v2 = fromV2({ allBlur: false, blurNames: true, blurMessages: false, blurMedia: false });
    check("v2 names only becomes Custom with names", effective(v2).categories, ["names"]);
    check("v2 turned off stays off", fromV2({ allBlur: false }).enabled, false);
    check("v2 never configured becomes on", fromV2({}).enabled, true);
    const paused = { ...d, ...actions.pause(10)(d) };
    check("pause masks nothing", effective(paused).mode, "off");
    check("pause ends by itself", effective(paused, { now: Date.now() + 601000 }).mode, "full");
    const off = { ...v2, ...actions.toggleMasking(v2) };
    check("turning off and on keeps category choices", effective({ ...off, ...actions.toggleMasking(off) }).categories, ["names"]);
    check("Presentation Mode forces hold to peek", effective({ ...d, presentation: true }).peek, "hold");
    check("away masks even when off", effective({ ...d, enabled: false }, { away: true }).mode, "full");
    const snowMonths = (zone) => [...Array(12).keys()].filter((m) => isWinter(d, new Date(2026, m, 15), zone));
    check("snow in Dhaka, London, New York: December to February", ["Asia/Dhaka", "Europe/London", "America/New_York"].map(snowMonths), [[0, 1, 11], [0, 1, 11], [0, 1, 11]]);
    check("snow in Sydney, Buenos Aires, Johannesburg: June to August", ["Australia/Sydney", "America/Argentina/Buenos_Aires", "Africa/Johannesburg"].map(snowMonths), [[5, 6, 7], [5, 6, 7], [5, 6, 7]]);
    check("snow ends by itself on 1 March", [isWinter(d, new Date(2027, 1, 28, 23, 59), "Asia/Dhaka"), isWinter(d, new Date(2027, 2, 1), "Asia/Dhaka")], [true, false]);
    check("snow: always and off", [isWinter({ ...d, winter: "on" }, new Date(2026, 6, 1), "Asia/Dhaka"), isWinter({ ...d, winter: "off" }, new Date(2026, 0, 1), "Asia/Dhaka")], [true, false]);
    check("English and Bangla have the same strings", Object.keys(ctx.WPPStrings.bn).sort(), Object.keys(ctx.WPPStrings.en).sort());

    // --- Two pages and the worker writing at the same time ---
    const tick = () => new Promise((r) => setTimeout(r, 2));
    const fakeArea = (data) => ({ data, async get(k) { await tick(); const o = {}; for (const key of [k].flat()) if (key in data) o[key] = structuredClone(data[key]); return o; }, async set(o) { await tick(); Object.assign(data, structuredClone(o)); }, async remove(k) { await tick(); for (const key of [k].flat()) delete data[key]; } });
    const fakeLocks = () => { let last = Promise.resolve(); return { request: (_, job) => { const run = last.then(job); last = run.catch(() => {}); return run; } }; };
    const context = (local, sync, locks) => {
        const heard = [];
        const c = vm.createContext({ navigator: locks ? { locks } : undefined, chrome: { storage: { local, sync, onChanged: { addListener: (f) => heard.push(f), removeListener: (f) => heard.splice(heard.indexOf(f), 1) } } } });
        vm.runInContext(readFileSync(join(EXT, "shared/settings.js"), "utf8"), c);
        return { ...c.WPPSettings, heard };
    };
    {
        const local = fakeArea({ settings: {} }), sync = fakeArea({}), locks = fakeLocks();
        const [a, b, c] = [1, 2, 3].map(() => context(local, sync, locks));
        await Promise.all([a.update({ strength: 20 }), b.update({ peek: "never" }), c.update(c.actions.toggleCover), a.update({ theme: "dark" })]);
        const s = local.data.settings;
        check("three contexts saving at once: no change is lost", [s.strength, s.peek, s.cover, s.theme], [20, "never", true, "dark"]);
        const plain = context(fakeArea({}), sync, null);
        check("no Web Locks: saving still works", (await plain.update({ strength: 9 })).strength, 9);
    }
    {
        const local = fakeArea({ settings: { strength: 8 } }), w = context(local, fakeArea({}), null), got = [];
        w.watch((s) => got.push(s.strength));
        w.heard[0]({ settings: { newValue: { strength: 24 } } }, "local");   // newer change, before the first read ends
        await new Promise((r) => setTimeout(r, 30));
        check("a slow first read never replaces a newer change", got, [24]);
    }
    {
        const old = { allBlur: false, blurNames: true, other: 1 }, local = fakeArea({}), sync = fakeArea({ ...old }), m = context(local, sync, null);
        await m.update({}); await m.forgetV2();
        check("v2 choices move over, then only the old keys are deleted", [local.data.settings.mode, local.data.settings.names, sync.data], ["custom", true, { other: 1 }]);
        delete local.data.settings;
        check("clearing local storage later gives defaults, not v2 choices", (({ enabled, mode }) => [enabled, mode])(await m.load()), [true, "full"]);
        const broken = context(fakeArea({}), { ...fakeArea({}), remove: () => Promise.reject(new Error("sync off")) }, null);
        check("failing to delete the old keys breaks nothing", [await broken.forgetV2(), (await broken.load()).enabled], [undefined, true]);
    }
    check("resume ends a pause and masks again", effective({ ...paused, ...actions.resume(paused) }).mode, "full");
    check("Presentation Mode respects Never: no Alt peek", effective({ ...d, presentation: true, peek: "never" }).peek, "never");
    check("a pause also holds back idle and away masking", effective(paused, { away: true }).mode, "off");

    const json = (p) => JSON.parse(readFileSync(join(EXT, p), "utf8"));
    const manifest = json("manifest.json"), en = json("_locales/en/messages.json"), bn = json("_locales/bn/messages.json");
    const used = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
    check("manifest texts exist in English and Bangla", [used.filter((k) => !en[k]?.message || !bn[k]?.message), Object.keys(bn).sort()], [[], Object.keys(en).sort()]);
    check("store limits: name 75, short name 12, description 132", [en, bn].map((l) => l.name.message.length <= 75 && l.shortName.message.length <= 12 && l.description.message.length <= 132), [true, true]);
    check("permissions are unchanged", [manifest.permissions, manifest.host_permissions, manifest.optional_permissions ?? null], [["storage", "scripting"], ["https://web.whatsapp.com/*"], null]);
    const code = ["popup.js", "popup.html", "options.js", "options.html", "shared/ui.js"].map((f) => readFileSync(join(EXT, f), "utf8")).join("\n");
    const built = /^(s_|c_|peek_|idle_|theme_|winter_|lang_)|Desc$/;   // keys put together at run time
    check("no unused interface text", Object.keys(ctx.WPPStrings.en).filter((k) => !built.test(k) && !new RegExp(`["'\`]${k}["'\`]`).test(code) && !["names", "previews", "messages", "media", "avatars", "typing"].includes(k)), []);
    check("every popup state has a title and a text", ["checking", "active", "limited", "partial", "waiting", "applying", "unknown", "login", "lock", "covered", "paused", "off", "reload", "noAccess", "elsewhere"].filter((k) => !ctx.WPPStrings.en[`s_${k}`] || !ctx.WPPStrings.en[`s_${k}Sub`]), []);
    execFileSync(process.execPath, [join(here, "../tools/build.mjs"), "--check"], { stdio: "inherit" });
    finish();
}

function finish() {
    console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `:\n - ${failures.join("\n - ")}` : ""}`);
    process.exit(failures.length ? 1 : 0);
}

// ---- Browser -------------------------------------------------------------------
const chrome = await launch();
const targets = async () => (await chrome.send("Target.getTargets")).targetInfos;
async function open(query = "", html = HTML) {
    const page = await chrome.newPage();
    page.html = html;
    page.on((m) => {
        if (m.method !== "Fetch.requestPaused") return;
        const { requestId, request } = m.params;
        const isPage = request.url.startsWith(WA) && !/favicon/.test(request.url);
        page.send("Fetch.fulfillRequest", {
            requestId, responseCode: isPage ? 200 : 404,
            responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }],
            body: Buffer.from(isPage ? page.html : "").toString("base64"),
        }).catch(() => {});
    });
    await page.send("Page.enable");
    await page.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    page.goto = async (q) => { await page.send("Page.navigate", { url: WA + q }); await until(() => page.evaluate("document.readyState==='complete'").catch(() => false)); await sleep(250); };
    await page.goto(query);
    return page;
}

try {
    // Open a tab first: Chrome can hang on loadUnpacked before its first window is
    // ready. The "leaks" group also uses it as a tab older than the extension.
    const early = await open();
    if (only !== "leaks") await early.close();
    // From the moment the extension touches the old tab, every frame must be masked.
    else await early.evaluate("leaks.length=0,window.expectMasked=()=>document.documentElement.matches('[data-wpp-ready],[data-wpp-mode]'),window.atStart=null,new MutationObserver(()=>{if(atStart===null&&document.documentElement.dataset.wppMode)atStart=[...document.querySelectorAll('[data-private]')].every(masked)}).observe(document.documentElement,{attributes:true}),1");
    const { id: extId } = await chrome.send("Extensions.loadUnpacked", { path: EXT });
    const base = `chrome-extension://${extId}/`;

    // An extension page gives the tests access to storage and the worker.
    let page;
    const ext = await chrome.newPage(`${base}options.html`);
    await sleep(500);
    // Waits until the test page shows the saved settings, however busy the PC is.
    const settled = async () => {
        const want = await ext.evaluate(`WPPSettings.load().then(s=>{const e=WPPSettings.effective(s);const on=e.mode!=='off';return [on?e.mode:null,on?e.categories.join(' '):null,on?e.peek:null,on&&e.presentation?'':null]})`);
        await until(async () => !page || same(want, await page.evaluate("['mode','on','peek','present'].map(k=>document.documentElement.getAttribute('data-wpp-'+k))")), 5000);
        await sleep(60);
    };
    const set = async (patch) => { await ext.evaluate(`WPPSettings.update(${JSON.stringify(patch)}).then(()=>1)`); await settled(); };
    const reset = (patch = {}) => ext.evaluate(`chrome.storage.local.set({settings:${JSON.stringify(patch)}}).then(()=>1)`).then(settled);
    const status = (page) => ext.evaluate(`(async()=>{for(const t of await chrome.tabs.query({url:"${WA}*"})){const r=await chrome.tabs.sendMessage(t.id,{type:"wpp-get-status",requestId:7}).catch(()=>null);if(r&&t.url===${JSON.stringify(page.url)})return r}})()`);

    const states = async () => (await status(page))?.state;
    const controls = () => page.evaluate(`[...document.querySelectorAll('[data-control]')].filter(masked).map(e=>e.textContent)`);

    if (only === "leaks") {
    console.log("\nInstall");
    check("already open tab becomes masked without a reload", await until(() => early.evaluate("document.documentElement.dataset.wppMode==='full' && [...document.querySelectorAll('[data-private]')].every(masked)")));
    check("welcome page opens", await until(async () => (await targets()).some((t) => t.url === `${base}options.html#welcome`)));
    check("starting in an open tab: the styles are there before the script turns masking on", await early.evaluate("atStart"));
    check("starting in an open tab: no readable frame after the script begins", [await early.evaluate("leaks"), await early.evaluate("document.body.checkVisibility({visibilityProperty:true})")], [[], true]);

    console.log("\nCold load and live changes (every frame sampled)");
        page = await open("?a=1"); page.url = `${WA}?a=1`;
    check("no private item visible in any frame of a cold load", await page.evaluate("leaks"), []);
    check("frames were really sampled", await page.evaluate("frames_"), (n) => n > 5);
    for (let i = 0; i < 5; i++) await page.goto("?a=1");
    check("five reloads: no leak", await page.evaluate("leaks"), []);
    await page.evaluate(`(async()=>{for(let i=0;i<60;i++){log.insertAdjacentHTML('beforeend',msg('live '+i));if(i%3==0)document.getElementById('pane-side').insertAdjacentHTML('afterbegin',row(50+i));log.scrollTop=1e9;await new Promise(r=>setTimeout(r,16))}})()`);
    check("60 fast messages while the page keeps changing: no leak", await page.evaluate("leaks"), []);
    await page.evaluate(`(async()=>{const r=document.querySelector('#pane-side [data-testid=cell-frame-container]');r.className='cell recycled';r.querySelector('span[title]').title='New';r.querySelector('span[title]').textContent='Recycled';await new Promise(r=>setTimeout(r,60))})()`);
    check("recycled row with rewritten classes: no leak", await page.evaluate("leaks"), []);
    await page.evaluate(`(async()=>{document.getElementById('main').remove();await new Promise(r=>setTimeout(r,60));document.getElementById('app').insertAdjacentHTML('beforeend','<div id="main"><header><b data-private="names">Unknown header</b></header><div id="log"><div><p data-private="messages">no known marker</p></div></div></div>');await new Promise(r=>setTimeout(r,60));document.querySelector('#log p').firstChild.data='edited in place';await new Promise(r=>setTimeout(r,60))})()`);
    check("chat rebuilt with no known markers: still masked", await page.evaluate("leaks"), []);
    await page.evaluate(`document.documentElement.removeAttribute('data-wpp-mode'), new Promise(r=>setTimeout(r,60))`);
    check("page removing our flag: flag returns, no leak", [await page.evaluate("document.documentElement.dataset.wppMode"), await page.evaluate("leaks")], ["full", []]);
    await page.goto("?page=slow"); await sleep(800);
    check("slow app start: no leak", await page.evaluate("leaks"), []);

    console.log("\nExtension update");
    await reset({}); await page.goto("?a=1");
    await ext.evaluate("chrome.storage.sync.set({allBlur:false,blurNames:true}).then(()=>1)");
    for (const p of [page, early]) await p.evaluate("document.documentElement.dataset.old='1',leaks.length=0,window.expectMasked=()=>true,1");
    // Loading the same folder again is what Chrome does on an update: the old copy
    // loses its connection and onInstalled reports "update".
    for (let i = 0; i < 2; i++) { await chrome.send("Extensions.loadUnpacked", { path: EXT }); await sleep(1500); }
    check("open tabs stay masked after two updates", [await page.evaluate("[...document.querySelectorAll('[data-private]')].every(masked)"), await early.evaluate("[...document.querySelectorAll('[data-private]')].every(masked)")], [true, true]);
    check("no readable frame during the updates", [await page.evaluate("leaks"), await early.evaluate("leaks")], [[], []]);
    const ext2 = await chrome.newPage(`${base}options.html`); await sleep(500);
    check("the update deletes the old synced v2 keys", await ext2.evaluate("chrome.storage.sync.get().then(o=>Object.keys(o))"), []);
    await ext2.evaluate("WPPSettings.update({strength:18}).then(()=>1)"); await sleep(300);
    check("the new copy is in charge after an update", await page.evaluate("document.documentElement.style.getPropertyValue('--wpp-blur')"), "18px");
    // This tab never had the sheet from the manifest, so one removal must empty it.
    await early.evaluate("window.expectMasked=()=>false");
    await ext2.evaluate(`(async()=>{for(const t of await chrome.tabs.query({url:"${WA}"}))await chrome.scripting.removeCSS({target:{tabId:t.id},files:["content/mask.css"]})})()`); await sleep(150);
    check("updates do not pile up copies of mask.css", await early.evaluate("[...document.querySelectorAll('[data-private]')].some(masked)"), false);
    await early.close();

    console.log("\nExtension removed");
    await page.evaluate("document.title='(5) Somebody',window.expectMasked=()=>false,new Promise(r=>setTimeout(r,80))");
    const hiddenTitle = await page.evaluate("document.title");
    await chrome.send("Extensions.uninstall", { id: extId }); await sleep(1000);
    check("just after removal the page is still masked", await page.evaluate("[...document.querySelectorAll('[data-private]')].every(masked)"));
    await until(() => page.evaluate("!document.documentElement.dataset.wppMode"), 16000);
    check("later the page is put back: title, flags, markers", await page.evaluate("[document.title,document.documentElement.getAttributeNames().filter(n=>n.startsWith('data-wpp')),document.documentElement.style.length,document.querySelectorAll('[data-wpp-auto]').length,[...document.querySelectorAll('[data-private]')].some(masked)]"), ["(5) Somebody", ["data-wpp-ready"], 0, 0, false]);
    check("title was hidden before that", hiddenTitle, "WhatsApp");
    } else { page = await open("?a=1"); page.url = `${WA}?a=1`; }
    // The welcome tab opens by itself and takes the focus, so let it come first.
    if (only !== "leaks") {
        await until(async () => (await targets()).some((t) => t.url.endsWith("#welcome")), 10000);
        await page.send("Page.bringToFront");
    }

    if (only === "modes") {
    console.log("\nCoverage by category");
    await page.goto("?a=1");
    const masked = () => page.evaluate(`(()=>{const o={};for(const e of document.querySelectorAll('[data-private]')){const c=e.dataset.private;(o[c]??=[0,0])[1]++;if(masked(e))o[c][0]++}return o})()`);
    const all = await masked();
    check("Everything: every private item masked", Object.values(all).every(([m, n]) => m === n && n > 0));
    check("Everything: no button masked", await controls(), []);
    const NONE = { names: false, previews: false, messages: false, media: false, avatars: false, typing: false };
    for (const c of ["names", "previews", "messages", "media", "avatars", "typing"]) {
        await reset({ mode: "custom", ...NONE, [c]: true });
        const m = await masked();
        const others = Object.entries(m).filter(([k, [x]]) => k !== c && x > 0).map(([k]) => k);
        // A whole bubble is masked for Messages, so its author and photo go too.
        const allowed = c === "messages" ? ["names", "media"] : [];
        check(`Custom ${c}: all ${m[c][1]} masked, nothing unexpected`, [m[c][0] === m[c][1], others.filter((o) => !allowed.includes(o)), await controls()], [true, [], []]);
    }
    await reset({ mode: "custom", ...NONE, names: true, previews: true });
    await page.evaluate(`document.querySelectorAll('[data-testid^=cell-frame-title],[data-testid^=cell-frame-secondary]').forEach(e=>e.dataset.testid='renamed')`);
    check("Custom: if WhatsApp renames row parts, whole rows are masked", await page.evaluate("[...document.querySelectorAll('#pane-side [data-private]')].every(masked)"));
    await reset({}); await page.goto("?a=1");
    await page.evaluate(`document.querySelectorAll('#pane-side [data-testid],#pane-side [role]').forEach(e=>{e.removeAttribute('data-testid');e.removeAttribute('role')})`);
    check("Unknown list structure: whole list is masked", await page.evaluate("[...document.querySelectorAll('#pane-side [data-private]')].every(masked)"));

    console.log("\nPeek");
    await reset({}); await page.goto("?a=1");
    await page.evaluate("window.expectMasked=()=>false");
    const at = (sel) => page.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    const move = async (sel) => { const [x, y] = sel ? await at(sel) : [790, 790]; await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); };
    const key = (type, k, code) => page.send("Input.dispatchKeyEvent", { type, key: k, code: k + "Left", windowsVirtualKeyCode: code, modifiers: type === "keyDown" && k === "Alt" ? 1 : 0 });
    const ROW1 = "[data-testid=list-item-1] [data-private=names]", ROW2 = "[data-testid=list-item-2] [data-private=names]";
    const shown = (sel) => page.evaluate(`!masked(document.querySelector(${JSON.stringify(sel)}))`);
    await move(ROW1); await sleep(300);
    check("hover shows only that row", [await shown(ROW1), await shown(ROW2)], [true, false]);
    await move(ROW2); await sleep(30);
    check("leaving masks it again at once", await shown(ROW1), false);
    await move(null); await reset({ peek: "delay" });
    await move(ROW1); await sleep(200);
    const soon = await shown(ROW1); await sleep(900);
    check("delayed hover: hidden first, shown later", [soon, await shown(ROW1)], [false, true]);
    check("delayed hover: no browser tooltip over a masked name", await page.evaluate("getComputedStyle(document.querySelector('#pane-side span[title]')).pointerEvents"), "none");
    await page.evaluate("window.altStopped=[],window.addEventListener('keydown',e=>altStopped.push(e.defaultPrevented)),1");
    await key("keyDown", "Alt", 18); await sleep(40);
    const heldInDelay = await page.evaluate("document.documentElement.hasAttribute('data-wpp-hold')"); await key("keyUp", "Alt", 18);
    await reset({}); await key("keyDown", "Alt", 18); await key("keyUp", "Alt", 18);
    await reset({ peek: "hold" }); await key("keyDown", "Alt", 18); await key("keyUp", "Alt", 18); await sleep(40);
    check("Alt is left alone unless holding it is the way to peek", [heldInDelay, await page.evaluate("altStopped")], [false, [false, false, true]]);
    await move(null); await reset({ peek: "never" }); await move(ROW1); await sleep(200);
    check("never: hover does nothing", await shown(ROW1), false);
    await move(null); await reset({ presentation: true }); await move(ROW1); await sleep(200);
    check("Presentation Mode: hover does nothing", await shown(ROW1), false);
    await key("keyDown", "Alt", 18); await sleep(60);
    check("Presentation Mode: Alt and hover shows one row", [await shown(ROW1), await shown(ROW2)], [true, false]);
    await key("keyUp", "Alt", 18); await sleep(60);
    check("releasing Alt masks at once", await shown(ROW1), false);
    await key("keyDown", "Alt", 18); await page.evaluate("window.dispatchEvent(new Event('blur'))"); await sleep(60);
    check("losing window focus masks at once", await shown(ROW1), false);
    await key("keyUp", "Alt", 18); await move(null);

    console.log("\nPresentation Mode pixels");
    const redPixels = async (p) => {
        const { data } = await p.send("Page.captureScreenshot", { format: "png" });
        return ext.evaluate(`(async()=>{const b=await createImageBitmap(await (await fetch("data:image/png;base64,${data}")).blob());const c=new OffscreenCanvas(b.width,b.height).getContext('2d');c.drawImage(b,0,0);const d=c.getImageData(0,0,b.width,b.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>d[i+1]+25&&d[i]>d[i+2]+25)n++;return n})()`);
    };
    await reset({ presentation: true });
    check("no private (red) pixel is left on screen", await redPixels(page), 0);
    const colours = async (sel) => {
        const { data } = await page.send("Page.captureScreenshot", { format: "png" });
        const box = await page.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+8,r.y+8,r.width-16,r.height-16].map(Math.round)})()`);
        return ext.evaluate(`(async()=>{const b=await createImageBitmap(await (await fetch("data:image/png;base64,${data}")).blob());const c=new OffscreenCanvas(b.width,b.height).getContext("2d");c.drawImage(b,0,0);const d=c.getImageData(...${JSON.stringify(box)}).data;const s=new Set();for(let i=0;i<d.length;i+=4)s.add(d[i]+","+d[i+1]+","+d[i+2]);return s.size})()`);
    };
    check("a masked row and a masked photo message are one flat colour", [await colours("[data-testid=list-item-2]"), await colours("[data-testid=msg-container]:has(img)")], [1, 1]);
    await set({ enabled: false, presentation: false });
    check("control: with masking off, red pixels are found", await redPixels(page), (n) => n > 1000);

    console.log("\nSelecting and copying");
    const selectAll = () => page.evaluate("(()=>{const s=getSelection();s.removeAllRanges();document.activeElement?.blur();document.execCommand('selectAll');const t=s.toString();s.removeAllRanges();return ['first','quoted secret','Ann added Bob','Person 2','secret preview 2'].filter(x=>t.includes(x))})()");
    const draft = () => page.evaluate("(()=>{const e=document.querySelector('[data-testid=conversation-compose-box-input]');e.focus();document.execCommand('selectAll');const t=getSelection().toString();e.blur();return t.trim()})()");
    const inMask = (sel) => page.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).userSelect`);
    const TEXT = "[data-testid=msg-container] .selectable-text";
    check("control: with masking off, text can be selected", await selectAll(), (t) => t.length === 5);
    for (const [name, patch] of [["Everything", {}], ["Presentation Mode", { presentation: true }], ["Custom messages", { mode: "custom", names: false, previews: false }]]) {
        await move(null); await reset(patch);
        const left = await selectAll();
        check(`${name}: masked text cannot be selected`, left, name.startsWith("Custom") ? (t) => !["first", "quoted secret", "Ann added Bob"].some((x) => t.includes(x)) : []);
        check(`${name}: the message box can still be selected and edited`, [await draft(), await page.evaluate("(()=>{const e=document.querySelector('[data-testid=conversation-compose-box-input] p');e.parentElement.focus();document.execCommand('insertText',false,'+');const ok=e.parentElement.textContent.includes('+');document.execCommand('undo');return ok})()")], ["secret draft", true]);
    }
    await reset({}); await move(TEXT); await sleep(250);
    check("text you peek at can be selected, and is locked again after", [await inMask(TEXT), await move(null).then(() => sleep(60)).then(() => inMask(TEXT))], ["text", "none"]);
    await set({ enabled: false });

    console.log("\nStatus is truthful");
    check("off", await states(), "off");
    await reset({}); let s = await status(page);
    check("active, with every visible item checked", [s.state, s.coverage.list.items > 0, s.coverage.chat.items > 0, s.coverage.list.items === s.coverage.list.masked], ["active", true, true, true]);
    check("status carries no page text", JSON.stringify(s), (j) => !/secret|Person|Author|Ann/.test(j));
    await page.evaluate(`document.head.insertAdjacentHTML('beforeend','<style id=x>[data-testid=msg-container]{--wpp-m:0 !important}</style>')`);
    check("limited when an item is not masked", await states(), "limited");
    await page.evaluate("x.remove()");
    // The marker alone must never be enough: here the page defeats the real effect.
    await page.evaluate(`document.head.insertAdjacentHTML('beforeend','<style id=x>#app #main #log [data-testid=msg-container]{filter:none !important}</style>')`);
    check("limited when the marker is there but nothing is really hidden", [await states(), await page.evaluate("getComputedStyle(document.querySelector('[data-testid=msg-container]')).getPropertyValue('--wpp-m').trim()")], ["limited", "1"]);
    await page.evaluate("x.textContent='#app #main #log [data-testid=msg-container]{filter:blur(0.5px) !important}'");
    check("limited when the blur is too weak to hide anything", await states(), "limited");
    await page.evaluate("x.remove()");
    await page.evaluate("log.insertAdjacentHTML('afterbegin','<div id=many style=\"font-size:5px;line-height:6px\">'+'<i>x</i> '.repeat(1300)+'</div>'),new Promise(r=>setTimeout(r,80))");
    s = await status(page);
    check("more on screen than one check covers: partial, not active", [s.state, s.coverage.chat.items, s.coverage.chat.masked], ["partial", 1000, 1000]);
    await page.evaluate("many.remove()");
    for (const c of ["media", "avatars", "typing", "names", "previews", "messages"]) {
        await reset({ mode: "custom", ...NONE, [c]: true });
        s = await status(page);
        const good = [s.state, s.coverage.list.items + s.coverage.chat.items > 0];
        const hit = { media: "#log .pic", avatars: "#pane-side img", typing: "[data-testid=conversation-compose-box-input]", names: "#pane-side [data-testid=cell-frame-title]", previews: "#pane-side [data-testid=cell-frame-secondary]", messages: "#log [data-testid=msg-container]" }[c];
        await page.evaluate(`document.head.insertAdjacentHTML('beforeend','<style id=x>#app#app#app ${hit}{filter:none !important}</style>')`);
        check(`Custom ${c} alone has a live check, and it notices a broken mask`, [...good, await states()], ["active", true, "limited"]);
        await page.evaluate("x.remove()");
    }
    await reset({}); await move(null); await until(async () => !(await shown(ROW1))); await sleep(100); const before = (await status(page)).coverage.list.items;
    await move(ROW1); await until(() => shown(ROW1)); s = await status(page);
    check("peeking at a row is not reported as a leak", [s.state, s.coverage.list.items < before, await shown(ROW1)], ["active", true, true]);
    await reset({ peek: "never" }); await sleep(100);
    check("with Never, hovering leaves every item in the check", (await status(page)).coverage.list.items, before);
    await move(null); await reset({});
    await reset({ cover: true });
    check("covered: body hidden and message shown", [await states(), await page.evaluate("getComputedStyle(document.body).visibility"), await page.evaluate("getComputedStyle(document.documentElement,'::after').content.length>20")], ["covered", "hidden", true]);
    await reset({ pausedUntil: Date.now() + 1500 });
    const pausedState = await states(); await sleep(1700);
    check("paused, then masks again by itself", [pausedState, await states()], ["paused", "active"]);
    await page.goto("?page=login");
    page.url = `${WA}?page=login`;
    check("sign-in page: QR code not masked", [await states(), await controls()], ["login", []]);
    await page.goto("?page=lock"); page.url = `${WA}?page=lock`;
    check("app lock: only the nickname is masked, password usable", [await states(), await controls(), await page.evaluate("masked(nick)")], ["lock", [], true]);
    check("app lock: no nickname visible in any frame of the load", await page.evaluate("leaks"), []);
    const moving = () => page.evaluate("lockpic.getAnimations({subtree:true}).filter(a=>a.playState==='running').length");
    check("app lock: picture and ring are moving", await moving(), 2);
    await move("#nick"); await sleep(120);
    check("app lock: hover shows neither name nor tooltip", [await shown("#nick"), await page.evaluate("getComputedStyle(nick).pointerEvents")], [false, "none"]);
    await move(null);
    await page.evaluate("nick.removeAttribute('title')");
    check("app lock: nickname masked even if its marker changes", [await shown("#nick"), await controls()], [false, []]);
    await reset({ lockFun: false });
    check("app lock: animation can be turned off, name stays masked", [await moving(), await shown("#nick")], [0, false]);
    await reset({});
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    check("app lock: reduced motion stops the animation", await moving(), 0);
    await page.send("Emulation.setEmulatedMedia", { features: [] });
    if (process.argv.includes("--shots")) for (const ms of [0, 550, 3100, 6100]) {
        await page.evaluate(`lockpic.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=${ms}})`);
        mkdirSync(join(here, "shots"), { recursive: true });
        writeFileSync(join(here, "shots", `lock-${ms}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png", clip: { x: 380, y: 20, width: 440, height: 330, scale: 1 } })).data, "base64"));
    }
    await page.evaluate("leaks.length=0,window.expectMasked=()=>true,unlock(),new Promise(r=>setTimeout(r,120))");
    check("unlocking: masked in every frame", [await states(), await page.evaluate("leaks")], ["active", []]);
    await page.evaluate("lockNow(),new Promise(r=>setTimeout(r,60))");
    check("locking again: password box usable", [await states(), await controls()], ["lock", []]);
    console.log("\nPage recognition");
    await page.goto("?a=1"); page.url = `${WA}?a=1`;
    await page.evaluate("leaks.length=0,document.querySelector('#app').insertAdjacentHTML('beforeend','<div role=dialog id=dlg><input type=password></div>'),new Promise(r=>setTimeout(r,80))");
    check("a password box inside the app: chats stay masked", [await states(), await page.evaluate("leaks")], ["active", []]);
    await page.evaluate("dlg.remove()");
    await page.evaluate("leaks.length=0,document.querySelector('#app').insertAdjacentHTML('beforeend','<div data-testid=lock-screen-landing-window id=ls><main><div><div>pic</div><div><span title=N>N</span></div><input type=password></div></main></div>'),new Promise(r=>setTimeout(r,80))");
    check("the real lock screen wins over the app, and chats behind it stay masked", [await states(), await page.evaluate("leaks"), await page.evaluate("masked(ls.querySelector('input'))")], ["lock", [], false]);
    await page.evaluate("ls.remove(),new Promise(r=>setTimeout(r,80))");
    check("when the lock screen goes, the app is recognised again", await states(), "active");
    for (const [name, patch] of [["Everything", {}], ["Custom", { mode: "custom", media: false }], ["Presentation Mode", { presentation: true }]]) {
        await reset(patch);
        await page.evaluate("leaks.length=0,goOdd(),new Promise(r=>setTimeout(r,80))");
        check(`${name}: an app that turns into an unknown page is covered, not trusted`, [await states(), await page.evaluate("leaks"), await page.evaluate("[...document.querySelectorAll('[data-private]')].every(masked)")], ["applying", [], true]);
        await page.evaluate("goApp(),new Promise(r=>setTimeout(r,80))");
    }
    await reset({});
    await page.goto("?page=odd"); page.url = `${WA}?page=odd`;
    check("unrecognised page: covered, never called active", [await states(), await page.evaluate("[...document.querySelectorAll('[data-private]')].every(masked)")], ["applying", true]);
    page.url = `${WA}?a=1`;

    }

    if (only === "ui") {
    console.log("\nTitle, idle, shortcuts, badge");
    await page.goto("?a=1");
    const hidden = await page.evaluate("document.title");
    await page.evaluate("document.title='(4) New Person', new Promise(r=>setTimeout(r,50))");
    const still = await page.evaluate("document.title");
    await set({ hideTitle: false });
    check("title hidden, stays hidden, comes back", [hidden, still, await page.evaluate("document.title")], ["WhatsApp", "WhatsApp", "(4) New Person"]);
    await reset({ enabled: false, awayOnBlur: true });
    await page.evaluate("window.dispatchEvent(new Event('blur')), new Promise(r=>setTimeout(r,60))");
    check("leaving the window masks everything", await page.evaluate("document.documentElement.dataset.wppMode"), "full");
    const swInfo = await until(async () => (await targets()).find((t) => t.type === "service_worker" && t.url.startsWith(base)));
    const sw = await chrome.attach(swInfo.targetId);
    await reset({});
    const press = async (c) => { await sw.evaluate(`chrome.commands.onCommand.dispatch("${c}")`); await sleep(300); return ext.evaluate("WPPSettings.load()"); };
    await page.send("Page.bringToFront");
    check("shortcut: masking off then on", [(await press("toggle-masking")).enabled, (await press("toggle-masking")).enabled], [false, true]);
    check("shortcut: presentation", (await press("toggle-presentation")).presentation, true);
    check("shortcut: cover", (await press("toggle-cover")).cover, true);
    const badge = () => ext.evaluate(`(async()=>{const [t]=await chrome.tabs.query({url:"${WA}*"});return chrome.action.getBadgeText({tabId:t.id})})()`);
    await reset({}); await page.send("Page.bringToFront");
    check("badge shows ON only after the check", await until(async () => (await badge()) === "ON"));
    await reset({ enabled: false });
    check("switching the away option off ends the away state", await page.evaluate("document.documentElement.dataset.wppMode===undefined"));
    check("badge shows OFF", await until(async () => (await badge()) === "OFF"));

    console.log("\nTwo tabs and rapid changes");
    const second = await open("?b=2"); second.url = `${WA}?b=2`;
    await reset({}); await sleep(100);
    check("both tabs masked", [await page.evaluate("document.documentElement.dataset.wppMode"), await second.evaluate("document.documentElement.dataset.wppMode")], ["full", "full"]);
    check("21 rapid toggles end in the right state", await ext.evaluate(`(async()=>{for(let i=0;i<21;i++)WPPSettings.update(WPPSettings.actions.toggleMasking);return (await WPPSettings.update({})).enabled})()`), false);
    await second.close(); await reset({});

    console.log("\nPopup");
    const popup = await chrome.newPage(`${base}popup.html`);
    await popup.send("Emulation.setDeviceMetricsOverride", { width: 330, height: 600, deviceScaleFactor: 2, mobile: false });
    await sleep(700);
    const P = (e) => popup.evaluate(e);
    check("not on WhatsApp: never claims active", await P("hero.dataset.state"), "elsewhere");
    check("popup fits Chrome's 600 px limit", await P("document.documentElement.scrollHeight"), (h) => h <= 600);
    // The popup asks about the active tab; point that question at the test page.
    const pointAt = (url) => P(`(async()=>{const real=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async()=>real({url:${JSON.stringify(url)}});await refresh();return hero.dataset.state})()`);
    check("on WhatsApp: shows the page's own answer", await pointAt(`${WA}?a=1`), "active");
    check("chips are locked in Everything", await P("[...document.querySelectorAll('.chip')].every(c=>c.disabled)"));
    await reset({ mode: "custom" }); await set({ presentation: true }); await sleep(150);
    await P("modeFull.click(), new Promise(r=>setTimeout(r,200))");
    check("Presentation Mode locks both mode buttons and keeps the saved mode", [await P("[modeFull.disabled,modeCustom.disabled]"), await ext.evaluate("WPPSettings.load().then(s=>s.mode)")], [[true, true], "custom"]);
    await reset({}); await sleep(150);
    await P("pauseBtn.click(), new Promise(r=>setTimeout(r,400))");
    check("Pause turns into Resume now", [await P("pauseBtn.textContent"), await P("pauseBtn.disabled"), await P("hero.dataset.state"), await P("[...document.querySelectorAll('.chip-state')].map(e=>e.textContent).join()")], ["Resume now", false, "paused", Array(6).fill("Chosen").join()]);
    await P("pauseBtn.click(), new Promise(r=>setTimeout(r,400))");
    check("Resume now masks again", [await P("pauseBtn.textContent"), await page.evaluate("document.documentElement.dataset.wppMode")], ["Pause 10 min", "full"]);
    check("an older answer never replaces a newer one", await P(`(async()=>{const real=askPage;let go;askPage=()=>new Promise(r=>{go=()=>r({state:"reload"})});const old=refresh();askPage=async()=>({state:"login"});await refresh();go();await old;askPage=real;return hero.dataset.state})()`), "login");
    const opened = (stub, click) => P(`(async()=>{const q=chrome.tabs.query,c=chrome.permissions.contains,n=chrome.tabs.create,w=window.close;let url="";chrome.tabs.query=async()=>[{id:1}];chrome.permissions.contains=async()=>${stub};chrome.tabs.create=async(o)=>{url=o.url};window.close=()=>{};await refresh();const r=[hero.dataset.state,statusSub.textContent,fixBtn.hidden?"":fixBtn.textContent];${click ? "fixBtn.click();" : ""}chrome.tabs.query=q;chrome.permissions.contains=c;await new Promise(r=>setTimeout(r,20));chrome.tabs.create=n;window.close=w;await refresh();return [...r,url]})()`);
    check("no site access: says where to go and opens that page", await opened(false, true), ["noAccess", "Open the extension's page, find Site access and allow web.whatsapp.com", "Open extension page", `chrome://extensions/?id=${extId}`]);
    await reset({ cover: true }); await sleep(150);
    check("cover left on: the popup says so before WhatsApp is open", (await opened(true, false))[1], "Cover is on. WhatsApp Web opens covered.");
    await reset({}); await sleep(150);
    await P("modeCustom.click(), new Promise(r=>setTimeout(r,250))");
    await P("document.getElementById('chip-media').click(), new Promise(r=>setTimeout(r,250))");
    check("Custom: a chip click is saved", await ext.evaluate("WPPSettings.load().then(s=>[s.mode,s.media,s.names])"), ["custom", false, true]);
    await P("mainBtn.click(), new Promise(r=>setTimeout(r,400))");
    check("Turn off masking really removes all masks", await page.evaluate("[...document.querySelectorAll('[data-private]')].some(masked)"), false);
    check("popup then says Off", await until(async () => (await P("hero.dataset.state")) === "off"));
    check("while off, chips say Chosen, not On, and keep the choice", await P("['names','media'].map(c=>{const e=document.getElementById('chip-'+c);return [e.getAttribute('aria-pressed'),e.querySelector('.chip-state').textContent]})"), [["true", "Chosen"], ["false", "Off"]]);
    await reset({}); await sleep(200);
    await P("(()=>{window.realSet=chrome.storage.local.set;chrome.storage.local.set=()=>Promise.reject(new Error('disk'));document.getElementById('presentation').click()})()");
    await sleep(300);
    check("failed save: error shown, switch goes back", await P("[toast.classList.contains('error'),document.getElementById('presentation').checked]"), [true, false]);
    await P("chrome.storage.local.set=realSet,toast.className='toast'");

    console.log("\nAccessibility");
    const A11Y = `(()=>{const bad=[];const lum=(c)=>{const v=c.map(x=>x/255).map(x=>x<=.03928?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
      const ctx=new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});const px=(layers)=>{ctx.clearRect(0,0,1,1);for(const l of layers){ctx.fillStyle=l;ctx.fillRect(0,0,1,1)}return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};
      const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const e=w.currentNode.parentElement;if(!w.currentNode.data.trim()||!e.checkVisibility()||e.closest('script,style,.toast,option,:disabled,.disabled'))continue;
      const layers=[];let grad=false;for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(/gradient/.test(s.backgroundImage)&&n!==document.body)grad=true;layers.unshift(s.backgroundColor)}if(grad)continue;
      const bg=px(['#fff',...layers]);const fg=px([\`rgb(\${bg})\`,getComputedStyle(e).color]);const a=lum(bg),b=lum(fg);const r=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(r<4.5)bad.push(e.textContent.trim().slice(0,24)+' '+r.toFixed(2))}
      for(const i of document.querySelectorAll('input,select,button')){const n=(i.getAttribute('aria-labelledby')||'').split(' ').map(x=>document.getElementById(x)?.textContent).join('')||i.getAttribute('aria-label')||i.textContent.trim();if(!n&&!i.hidden)bad.push('no name: '+i.id)}
      if(!document.documentElement.lang||!document.title)bad.push('lang or title');return [...new Set(bad)]})()`;
    const options = await chrome.newPage(`${base}options.html`);
    for (const [name, p] of [["popup", popup], ["settings", options]]) for (const theme of ["light", "dark"]) {
        await reset({ theme, mode: "custom" }); await sleep(450);
        check(`${name}, ${theme}: contrast 4.5:1 and names on all controls`, await p.evaluate(A11Y), []);
    }
    const flakes = () => Promise.all([popup, options].map((p) => p.evaluate("[...document.querySelectorAll('.snow i')].filter(e=>e.checkVisibility()).length")));
    await reset({ winter: "on" }); await sleep(200);
    check("winter snow shows in popup and settings", await flakes(), (n) => n.every((x) => x > 10));
    check("snow never blocks a click", await P("(()=>{const r=mainBtn.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===mainBtn})()"));
    check("no snow on the WhatsApp page", await page.evaluate("document.querySelectorAll('.snow').length"), 0);
    for (const p of [popup, options]) await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    check("reduced motion: no snow", await flakes(), [0, 0]);
    for (const p of [popup, options]) await p.send("Emulation.setEmulatedMedia", { features: [] });
    await reset({ winter: "off" }); await sleep(200);
    check("snow can be turned off", await flakes(), [0, 0]);
    await reset({ lang: "bn", winter: "on" }); await sleep(300);
    check("Bangla: popup text and size", [await P("document.documentElement.lang"), await P("document.documentElement.scrollHeight<=600"), await P("document.documentElement.scrollWidth<=330")], ["bn", true, true]);
    await options.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: false }); await sleep(200);
    check("settings page: no sideways scroll at 360 px", await options.evaluate("document.documentElement.scrollWidth<=360"));
    await reset({}); await sleep(200);
    const O = (e) => options.evaluate(e);
    await options.send("Page.bringToFront");
    await reset({ strength: 20, enabled: false }); await sleep(200);
    await O("resetBtn.focus(),resetBtn.click()"); await sleep(80);
    const asked = await O("[resetDialog.open,document.activeElement.id,resetDialog.textContent.includes('everything is masked')]");
    await options.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(150);
    check("reset asks first; Escape cancels and gives focus back", [asked, await O("[resetDialog.open,document.activeElement.id]"), await ext.evaluate("WPPSettings.load().then(s=>s.strength)")], [[true, "resetNo", true], [false, "resetBtn"], 20]);
    await O("resetBtn.click(),resetYes.click()"); await sleep(250);
    check("confirmed reset returns to defaults: everything masked", await ext.evaluate("WPPSettings.load().then(s=>[s.strength,s.enabled,s.mode])"), [12, true, "full"]);
    const demoPeek = async (patch) => { await reset(patch); await sleep(120); return O("demo.dataset.peek"); };
    check("settings preview follows Never in Presentation Mode", [await demoPeek({ presentation: true }), await demoPeek({ presentation: true, peek: "never" })], ["hold", "never"]);
    await O("shortcutsBtn.click()");
    check("Change shortcuts opens the browser's shortcuts page", await until(async () => (await targets()).some((t) => /^(chrome|edge):\/\/extensions\/shortcuts/.test(t.url))));
    await reset({}); await sleep(200);
    check("locked settings are really disabled", await options.evaluate("['names','typing'].every(i=>document.getElementById(i).disabled)"));

    if (process.argv.includes("--shots")) {
        const dir = join(here, "shots"); mkdirSync(dir, { recursive: true });
        const shot = async (p, name) => writeFileSync(join(dir, `${name}.png`), Buffer.from((await p.send("Page.bringToFront").then(() => sleep(400)).then(() => p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true }))).data, "base64"));
        await options.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 1650, deviceScaleFactor: 1, mobile: false });
        await reset({ theme: "light", winter: "on" }); await P("refresh()"); await sleep(400); await shot(popup, "popup-light"); await shot(options, "settings-light"); await shot(page, "page-everything");
        await reset({ theme: "dark", mode: "custom", media: false, lang: "bn", winter: "on" }); await P("refresh()"); await sleep(400); await shot(popup, "popup-dark-bn"); await shot(options, "settings-dark-bn");
        await reset({ presentation: true }); await sleep(200); await shot(page, "page-presentation"); await reset({});
    }

    }

    if (only === "speed") {
    // WhatsApp unmounts messages far outside the view, so a few hundred are live.
    await page.evaluate("window.expectMasked=()=>false");
    for (const [messages, chats, limited] of [[500, 100, true], [2000, 200, false]]) {
        console.log(`\nSpeed with ${messages} live messages and ${chats} chats${limited ? "" : " (for information, no limit)"}`);
        await reset({});
        await page.evaluate(`log.innerHTML=Array.from({length:${messages}},()=>msg('x')).join(''),document.getElementById('pane-side').innerHTML=Array.from({length:${chats}},(_,i)=>row(i)).join(''),new Promise(r=>setTimeout(r,800))`);
        const adds = await page.evaluate(`(()=>{const t=[];for(let i=0;i<40;i++){const a=performance.now();log.insertAdjacentHTML('beforeend',msg('y'));document.body.offsetHeight;getComputedStyle(log.lastElementChild.querySelector('[data-testid=msg-container]')).filter;t.push(performance.now()-a)}t.sort((a,b)=>a-b);return [t[20],t[37]]})()`);
        const turnOn = [];
        for (let i = 0; i < 6; i++) {
            await reset({ enabled: false });
            await page.evaluate(`window.done=new Promise(r=>new MutationObserver((m,o)=>{const a=performance.now();getComputedStyle(log.lastElementChild.querySelector('[data-testid=msg-container]')).filter;document.body.offsetHeight;o.disconnect();r(performance.now()-a)}).observe(document.documentElement,{attributes:true,attributeFilter:['data-wpp-mode']})),1`);
            await ext.evaluate("WPPSettings.update({enabled:true}).then(()=>1)");
            turnOn.push(await page.evaluate("done"));
        }
        turnOn.sort((a, b) => a - b);
        console.log(`        one new message: median ${adds[0].toFixed(1)} ms, p95 ${adds[1].toFixed(1)} ms\n        turning masking on: median ${turnOn[3].toFixed(0)} ms, worst ${turnOn[5].toFixed(0)} ms`);
        await reset({}); const checks = [];
        for (let i = 0; i < 15; i++) checks.push(await ext.evaluate(`(async()=>{const [t]=await chrome.tabs.query({url:"${WA}*"});const a=performance.now();await chrome.tabs.sendMessage(t.id,{type:"wpp-get-status",requestId:1});return performance.now()-a})()`));
        checks.sort((a, b) => a - b);
        console.log(`        one live check, with messaging: median ${checks[7].toFixed(1)} ms, worst ${checks[14].toFixed(1)} ms`);
        if (!limited) continue;
        check("one new message stays under a 16 ms frame (p95)", adds[1], (n) => n < 16);
        // The goal is 100 ms, which a quiet PC reaches and a busy one does not.
        // This limit only catches real regressions.
        check("turning masking on takes under 300 ms (median)", turnOn[3], (n) => n < 300);
    }
    }
} catch (e) {
    failures.push("group crashed"); console.error(e);
} finally {
    await chrome.close();
}
finish();
