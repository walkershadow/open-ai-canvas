// Real application routes; isolated test credentials and source Auth.js session only.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const origin = process.env.P5_WEB_ORIGIN;
const info = JSON.parse(await readFile(process.env.P5_BROWSER_INFO, "utf8"));
if (!origin?.startsWith("http://127.0.0.1:") || !info.proxyURL.startsWith("https://127.0.0.1:")) throw Error("loopback test environment required");
const output = resolve("../.local/cache/p5-browser");
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "p5-chrome-"));
const chrome = spawn(
    process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", "--ignore-certificate-errors", `--user-data-dir=${profile}`, "about:blank"],
    { stdio: "ignore" },
);
const connections = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, timeout = 90000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        try {
            const result = await fn();
            if (result) return result;
        } catch {}
        await sleep(300);
    }
    throw Error(`Timeout: ${label}`);
}
async function cdp(url) {
    const ws = new WebSocket(url),
        pending = new Map();
    let id = 0;
    await new Promise((yes, no) => {
        ws.addEventListener("open", yes, { once: true });
        ws.addEventListener("error", no, { once: true });
    });
    ws.addEventListener("message", ({ data }) => {
        const m = JSON.parse(data);
        if (m.id && pending.has(m.id)) {
            const p = pending.get(m.id);
            pending.delete(m.id);
            clearTimeout(p.timer);
            m.error ? p.no(Error(JSON.stringify(m.error))) : p.yes(m.result);
        }
    });
    const send = (method, params = {}) =>
        new Promise((yes, no) => {
            const next = ++id;
            const timer = setTimeout(() => {
                pending.delete(next);
                no(Error(`CDP ${method} timeout`));
            }, 60000);
            pending.set(next, { yes, no, timer });
            ws.send(JSON.stringify({ id: next, method, params }));
        });
    connections.push(ws);
    return send;
}
let port, browser, user, admin;
async function page(context) {
    const { targetId } = await browser("Target.createTarget", { url: "about:blank", browserContextId: context });
    const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.id === targetId), "page target");
    const send = await cdp(target.webSocketDebuggerUrl);
    await send("Runtime.enable");
    await send("Page.enable");
    const evaluate = async (expression) => {
        const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    };
    const text = () => evaluate("document.body.innerText");
    const navigate = async (url) => {
        await send("Page.navigate", { url });
        await until(() => evaluate("document.readyState === 'complete'"), "navigation");
    };
    const screenshot = async (name) => {
        const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
        await writeFile(join(output, name + ".png"), Buffer.from(r.data, "base64"));
    };
    const click = async (expression) => {
        await send("Page.bringToFront");
        const point = await until(
            () => evaluate(`(()=>{const el=${expression}; if(!el||el.disabled)return null; el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return r.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2}:null})()`),
            "clickable element",
        );
        await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
    };
    const fill = async (selector, value) => {
        await send("Page.bringToFront");
        await until(() => evaluate(`!!document.querySelector(${JSON.stringify(selector)})`), "input");
        await evaluate(
            `(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
        );
    };
    return { send, evaluate, text, navigate, screenshot, click, fill, targetId };
}
const button = (pattern) => `Array.from(document.querySelectorAll('button')).find(b=>${pattern}.test(b.textContent))`;
async function login(p, name, next) {
    await p.navigate(origin + "/login?next=" + encodeURIComponent(next));
    await p.fill('input[autocomplete="username"]', name);
    await p.fill('input[autocomplete="current-password"]', info.password);
    await p.click("document.querySelector('button[type=submit]')");
    await until(async () => !(await p.evaluate("location.pathname")).startsWith("/login"), "login success");
    console.log("PASS login", name);
}
const panel = 'document.querySelector(\'section[aria-label="Balance migration"],section[aria-label="旧站余额迁移"]\')';
async function transfer(p, context, number) {
    // A prior interrupted browser runner may leave an unexchanged authorization.
    if (number === 1 && (await p.evaluate(`(${button("/Start balance migration|自主发起迁移/")})?.disabled && /等待旧站授权|Awaiting source authorization/.test((${panel})?.innerText||'')`))) {
        await p.click(button("/取消迁移|Cancel transfer/"));
        await until(() => p.evaluate(`!(${button("/Start balance migration|自主发起迁移/")})?.disabled`), "cancel interrupted authorization");
    }
    await p.click(button("/Start balance migration|自主发起迁移/"));
    const authorization = await until(() => p.evaluate(`(${panel})?.querySelector('a')?.href`), "source link");
    const parsed = new URL(authorization);
    const s = await page(context);
    // Test-only login seeds a real encrypted Auth.js cookie. The page and confirmation POST are real.
    await s.navigate(info.proxyURL + "/__test/browser-login?source_user_id=p5_browser_source&control=local-migration-test&next=" + encodeURIComponent(parsed.pathname + parsed.search));
    await until(async () => (await s.text()).includes("Destination account: p5_browser_user"), "real source account confirmation");
    await s.screenshot(`source-authorization-${number}`);
    await until(() => s.evaluate(`(()=>{const el=${button("/Confirm destination and get code/")};return el&&Object.keys(el).some(k=>k.startsWith('__reactProps')&&typeof el[k]?.onClick==='function')})()`), "source confirmation hydration");
    await s.click(button("/Confirm destination and get code/"));
    let code;
    try {
        code = await until(() => s.evaluate("document.querySelector('textarea[readonly]')?.value"), "authorization code");
    } catch (e) {
        await s.screenshot("source-confirmation-failure");
        console.error("source", await s.text());
        throw e;
    }
    await p.fill('input[placeholder="One-time code from the old site"],input[placeholder="旧站一次性授权码"]', code);
    await p.click(button("/Confirm remaining balance transfer|确认迁移剩余额度/"));
    await until(() => p.evaluate(`!(${panel})?.querySelector('a') && (${panel})?.innerText.includes('completed') || !(${panel})?.querySelector('a') && /Completed|迁移完成/.test((${panel})?.innerText||'')`), "transfer completed");
    const sync = await fetch(info.sourceURL + "/__test/sync", { method: "POST", headers: { "Content-Type": "application/json", "X-Test-Control": "local-migration-test" }, body: JSON.stringify({ source_user_id: "p5_browser_source" }) });
    if (!sync.ok) throw Error("test sync worker failed");
    await p.click(button("/resume this transfer|恢复原迁移/"));
    await until(() => p.evaluate("fetch('/api/wallet/migrations').then(r=>r.json()).then(r=>r.data.migrations[0].syncStatus==='succeeded')"), "browser recovery confirmed sync");
    await p.screenshot(`wallet-completed-${number}`);
    await browser("Target.closeTarget", { targetId: s.targetId });
    const startDisabled = await p.evaluate(`(${button("/Start balance migration|自主发起迁移/")})?.disabled`);
    if (!startDisabled) throw Error("default one-success restriction absent");
    console.log("PASS real source authorization and transfer", number, "default subsequent transfer disabled");
}
try {
    port = Number(
        (
            await until(async () => {
                try {
                    return await readFile(join(profile, "DevToolsActivePort"), "utf8");
                } catch {
                    return null;
                }
            }, "Chrome")
        ).split("\n")[0],
    );
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    browser = await cdp(version.webSocketDebuggerUrl);
    const uc = (await browser("Target.createBrowserContext")).browserContextId,
        ac = (await browser("Target.createBrowserContext")).browserContextId;
    user = await page(uc);
    admin = await page(ac);
    await login(user, info.username, "/wallet");
    await until(() => user.evaluate(`!!(${panel})`), "wallet migration panel");
    await transfer(user, uc, 1);
    await login(admin, info.adminUsername, "/admin/users");
    await until(async () => (await admin.text()).includes(info.username), "admin users list");
    await admin.click(
        `Array.from(document.querySelectorAll('tr')).find(r=>r.textContent.includes(${JSON.stringify(info.username)}))?.querySelector('button[title="详情"]') || Array.from(Array.from(document.querySelectorAll('tr')).find(r=>r.textContent.includes(${JSON.stringify(info.username)}))?.querySelectorAll('button')||[]).find(b=>/详情/.test(b.textContent)||b.getAttribute('aria-label')==='详情')`,
    );
    await admin.click("Array.from(document.querySelectorAll('[role=tab]')).find(e=>e.textContent.includes('余额迁移授权'))");
    await until(async () => (await admin.text()).includes("已入账 1 次"), "admin migration history");
    if (!(await admin.evaluate("document.querySelector('button[aria-label=\"允许余额迁移\"]')?.disabled"))) throw Error("reason must be required");
    await admin.fill('input[placeholder="填写授权或关闭原因（写入管理员审计）"]', "P5 isolated browser acceptance: allow one repeat");
    await admin.click("document.querySelector('button[aria-label=\"允许余额迁移\"]')");
    await until(() => admin.evaluate("document.querySelector('button[aria-label=\"允许余额迁移\"]')?.getAttribute('aria-checked') === 'true'"), "admin grant saved");
    await admin.screenshot("admin-repeat-granted");
    const audit = await admin.evaluate("fetch('/api/admin/users/p5_browser_user/audit-events').then(r=>r.json())");
    if (audit.data.events.filter((e) => e.action === "balance_migration.authorization" && e.summary === "P5 isolated browser acceptance: allow one repeat").length !== 1) throw Error("repeat authorization audit missing or duplicated");
    console.log("PASS administrator reason and one-repeat grant");
    const adjust = await fetch(info.sourceURL + "/__test/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Test-Control": "local-migration-test" },
        body: JSON.stringify({ source_user_id: "p5_browser_source", total_delta: "500000" }),
    });
    if (!adjust.ok) throw Error("source fixture adjustment failed");
    await user.navigate(origin + "/wallet");
    await transfer(user, uc, 2);
    const result = await user.evaluate("fetch('/api/wallet/migrations').then(r=>r.json())");
    if (result.data.eligibility.successfulCount !== 2 || result.data.migrations.filter((m) => m.status === "completed").length !== 2) throw Error("two completions not persisted");
    const wallet = await user.evaluate("fetch('/api/wallet?type=income').then(r=>r.json())");
    if (wallet.data.account.availableMicrocredits !== 200000200 || wallet.data.entries.filter((e) => e.type === "balance_migration").length !== 2) throw Error("wallet or ledger mismatch after repeat");
    console.log("PASS browser two completed transfers; third admission disabled");
    await writeFile(
        join(output, "result.json"),
        JSON.stringify(
            { successfulCount: 2, migrationIds: result.data.migrations.map((m) => m.id), assertions: ["real login", "source confirmation and code", "wallet completion", "admin reason required", "one repeat grant", "second completion", "third disabled"] },
            null,
            2,
        ),
    );
} catch (e) {
    for (const [name, p] of [
        ["user", user],
        ["admin", admin],
    ])
        if (p) {
            try {
                await p.screenshot(name + "-failure");
                console.error(name, await p.text());
            } catch {}
        }
    throw e;
} finally {
    for (const ws of connections) ws.close();
    chrome.kill("SIGTERM");
    await sleep(500);
    await rm(profile, { recursive: true, force: true });
}
