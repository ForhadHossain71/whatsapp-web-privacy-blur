// Loads the real extension in real Chrome and serves a made-up page at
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
const EXT = join(here, "..");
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
    check("snow: always and off", [isWinter({ ...d, winter: "on" }, new Date(2026, 6, 1), "Asia/Dhaka"), isWinter({ ...d, winter: "off" }, new Date(2026, 0, 1), "Asia/Dhaka")], [true, false]);    check("English and Bangla have the same strings", Object.keys(ctx.WPPStrings.bn).sort(), Object.keys(ctx.WPPStrings.en).sort());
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
    await early.close();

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
    await ext.evaluate("setTimeout(()=>chrome.runtime.reload(),50),1"); await sleep(2500);
    check("open tab stays masked after an extension reload", await page.evaluate("[...document.querySelectorAll('[data-private]')].every(masked)"));
    check("no leak in any frame meanwhile", await page.evaluate("leaks"), []);
    } else { page = await open("?a=1"); page.url = `${WA}?a=1`; }
    // The welcome tab opens by itself and takes the focus, so let it come first.
    await until(async () => (await targets()).some((t) => t.url.endsWith("#welcome")), 10000);
    await page.send("Page.bringToFront");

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
    check("no private (red) pixel is left on screen", await redPixels(page), 0);
    const colours = async (sel) => {
        const { data } = await page.send("Page.captureScreenshot", { format: "png" });
        const box = await page.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+8,r.y+8,r.width-16,r.height-16].map(Math.round)})()`);
        return ext.evaluate(`(async()=>{const b=await createImageBitmap(await (await fetch("data:image/png;base64,${data}")).blob());const c=new OffscreenCanvas(b.width,b.height).getContext("2d");c.drawImage(b,0,0);const d=c.getImageData(...${JSON.stringify(box)}).data;const s=new Set();for(let i=0;i<d.length;i+=4)s.add(d[i]+","+d[i+1]+","+d[i+2]);return s.size})()`);
    };
    check("a masked row and a masked photo message are one flat colour", [await colours("[data-testid=list-item-2]"), await colours("[data-testid=msg-container]:has(img)")], [1, 1]);
    await set({ enabled: false, presentation: false });
    check("control: with masking off, red pixels are found", await redPixels(page), (n) => n > 1000);

    console.log("\nStatus is truthful");
    check("off", await states(), "off");
    await reset({}); let s = await status(page);
    check("active, with every visible item checked", [s.state, s.coverage.list.items > 0, s.coverage.chat.items > 0, s.coverage.list.items === s.coverage.list.masked], ["active", true, true, true]);
    check("status carries no page text", JSON.stringify(s), (j) => !/secret|Person|Author|Ann/.test(j));
    await page.evaluate(`document.head.insertAdjacentHTML('beforeend','<style id=x>[data-testid=msg-container]{--wpp-m:0 !important}</style>')`);
    check("limited when an item is not masked", await states(), "limited");
    await page.evaluate("x.remove()");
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
    await P("modeCustom.click(), new Promise(r=>setTimeout(r,250))");
    await P("document.getElementById('chip-media').click(), new Promise(r=>setTimeout(r,250))");
    check("Custom: a chip click is saved", await ext.evaluate("WPPSettings.load().then(s=>[s.mode,s.media,s.names])"), ["custom", false, true]);
    await P("mainBtn.click(), new Promise(r=>setTimeout(r,400))");
    check("Turn off masking really removes all masks", await page.evaluate("[...document.querySelectorAll('[data-private]')].some(masked)"), false);
    check("popup then says Off", await P("hero.dataset.state"), "off");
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
