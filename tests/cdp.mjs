// Minimal Chrome DevTools client over a pipe. No npm dependencies.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Chrome first, then other Chromium browsers. CHROME_PATH overrides the search.
const WIN = ["C:/Program Files", "C:/Program Files (x86)", process.env.LOCALAPPDATA].filter(Boolean);
const CANDIDATES = [
    process.env.CHROME_PATH,
    ...["Google/Chrome/Application/chrome.exe", "Chromium/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"]
        .flatMap((p) => WIN.map((dir) => `${dir}/${p}`)),
    ...["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`),
    ...["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"].map((n) => `/usr/bin/${n}`),
    "/snap/bin/chromium",
].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ args = [] } = {}) {
    const bin = CANDIDATES.find((p) => existsSync(p));
    if (!bin) throw new Error("No Chromium browser found. Set CHROME_PATH.");
    console.log(`Browser: ${bin}`);
    const profile = mkdtempSync(join(tmpdir(), "wpp-test-"));
    const proc = spawn(bin, [
        "--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
        `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
        "--window-size=1200,800", "--disable-lcd-text", ...(process.env.CI ? ["--no-sandbox"] : []), ...args, "about:blank",
    ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });

    let nextId = 0, buffer = "";
    const pending = new Map(), listeners = new Set();
    proc.stdio[4].setEncoding("utf8");
    proc.stdio[4].on("data", (chunk) => {
        buffer += chunk;
        let end;
        while ((end = buffer.indexOf("\0")) >= 0) {
            const msg = JSON.parse(buffer.slice(0, end));
            buffer = buffer.slice(end + 1);
            if (msg.id) {
                const p = pending.get(msg.id);
                pending.delete(msg.id);
                if (!p) continue;
                if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
                else p.resolve(msg.result);
            } else listeners.forEach((l) => l(msg));
        }
    });
    proc.stdio[3].on("error", () => {});

    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out: ${String(params.expression || "").slice(0, 90)}`)); }, 15000);
        const settle = (fn) => (v) => { clearTimeout(timer); fn(v); };
        pending.set(id, { resolve: settle(resolve), reject: settle(reject), method });
        proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
    const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

    process.once("exit", () => proc.kill());

    // Commands sent before Chrome's first window exists can hang for good.
    const ready = async () => (await Promise.race([send("Target.getTargets"), sleep(1000)]).catch(() => null))
        ?.targetInfos.some((t) => t.type === "page");
    for (let i = 0; i < 20 && !(await ready()); i++) await sleep(150);

    async function attach(targetId) {
        const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
        const s = (method, params) => send(method, params, sessionId);
        await s("Runtime.enable");
        const evaluate = async (expression) => {
            const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
            if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
            return r.result.value;
        };
        return {
            targetId, sessionId, send: s, evaluate,
            on: (fn) => on((m) => m.sessionId === sessionId && fn(m)),
            close: () => send("Target.closeTarget", { targetId }),
        };
    }

    return {
        send, on, attach,
        async newPage(url = "about:blank") {
            const { targetId } = await send("Target.createTarget", { url });
            return attach(targetId);
        },
        async close() {
            const gone = new Promise((r) => proc.once("exit", r));
            send("Browser.close").catch(() => {});
            await Promise.race([gone, sleep(4000).then(() => proc.kill())]);
            await sleep(300);
            // Chrome's helper processes can hold files for a moment after it exits.
            for (let i = 0; i < 20 && existsSync(profile); i++) {
                try { rmSync(profile, { recursive: true, force: true }); } catch { await sleep(300); }
            }
        },
    };
}
