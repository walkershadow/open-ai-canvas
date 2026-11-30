import { afterAll, afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { Window } from "happy-dom";

const dom = new Window({ url: "http://localhost/", settings: { device: { prefersReducedMotion: "reduce" } } });
const originals = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    localStorage: dom.localStorage,
    HTMLElement: dom.HTMLElement,
    HTMLBodyElement: dom.HTMLBodyElement,
    HTMLHtmlElement: dom.HTMLHtmlElement,
    HTMLInputElement: dom.HTMLInputElement,
    HTMLTextAreaElement: dom.HTMLTextAreaElement,
    Element: dom.Element,
    Node: dom.Node,
    SVGElement: dom.SVGElement,
    ShadowRoot: dom.ShadowRoot,
    DocumentFragment: dom.DocumentFragment,
    Event: dom.Event,
    InputEvent: dom.InputEvent,
    MouseEvent: dom.MouseEvent,
    CustomEvent: dom.CustomEvent,
    MutationObserver: dom.MutationObserver,
    ResizeObserver: dom.ResizeObserver,
    getComputedStyle: dom.getComputedStyle.bind(dom),
    requestAnimationFrame: dom.requestAnimationFrame.bind(dom),
    cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
    IS_REACT_ACT_ENVIRONMENT: true,
})) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { App, ConfigProvider } = await import("antd");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { ExternalAPIKeysPane } = await import("../../src/pages/settings/external-api-keys-pane");
const { http } = await import("../../src/services/api/request");
const { useUserStore } = await import("../../src/stores/use-user-store");
const { setActiveUserScope } = await import("../../src/lib/user-scope");
const { i18n } = await import("../../src/i18n");
const secret = "yc_" + "a".repeat(64);
const item = { id: "key-a", name: "Agent", prefix: "yc_aaaaaaaa", scopes: ["tasks:read"], createdAt: "2026-01-01T00:00:00Z", expiresAt: null, revokedAt: null, lastUsedAt: null };
let root: ReturnType<typeof createRoot>;
let client: InstanceType<typeof QueryClient>;
let host: HTMLDivElement;
let get: ReturnType<typeof spyOn>;
let post: ReturnType<typeof spyOn>;
let remove: ReturnType<typeof spyOn>;
function account(id: string) {
    setActiveUserScope(id);
    useUserStore.getState().setUser({ id, username: id, displayName: id, role: "user", status: "active" });
}
beforeEach(() => {
    account("user-a");
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    get = spyOn(http, "get").mockResolvedValue([]);
    post = spyOn(http, "post").mockResolvedValue({ key: item, secret });
    remove = spyOn(http, "delete").mockResolvedValue({ revoked: true });
});
afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
    get.mockRestore();
    post.mockRestore();
    remove.mockRestore();
});
afterAll(() => {
    dom.happyDOM.abort();
    for (const [key, value] of originals) value ? Object.defineProperty(globalThis, key, value) : Reflect.deleteProperty(globalThis, key);
});
async function settle() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
    });
}
async function render() {
    await act(async () =>
        root.render(
            <ConfigProvider theme={{ token: { motion: false } }}>
                <App>
                    <QueryClientProvider client={client}>
                        <ExternalAPIKeysPane />
                    </QueryClientProvider>
                </App>
            </ConfigProvider>,
        ),
    );
    await settle();
}
async function click(text: string, container: ParentNode = document) {
    const button = Array.from(container.querySelectorAll("button")).find((node) => node.textContent?.replace(/\s/g, "") === text.replace(/\s/g, ""));
    expect(button, text).toBeDefined();
    await act(async () => button!.click());
    await settle();
}
async function create() {
    await click("创建密钥", host);
    const input = document.querySelector<HTMLInputElement>('input[id$="name"]')!;
    expect(input).not.toBeNull();
    await act(async () => {
        Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, "value")!.set!.call(input, "Agent");
        input.dispatchEvent(new dom.Event("input", { bubbles: true }));
        input.dispatchEvent(new dom.Event("change", { bubbles: true }));
    });
    const form = document.querySelector("form")!;
    await act(async () => {
        form.dispatchEvent(new dom.Event("submit", { bubbles: true, cancelable: true }));
    });
    await settle();
}
test("create secret appears once and never enters query or persistent caches", async () => {
    await render();
    await create();
    expect(post).toHaveBeenCalledTimes(1);
    const payload = post.mock.calls[0][1];
    expect(payload.scopes).not.toContain("tasks:write");
    expect(payload.scopes).not.toContain("payments:write");
    expect(Date.parse(payload.expiresAt)).toBeGreaterThan(Date.now());
    expect(document.querySelector("textarea")?.value).toBe(secret);
    expect(
        JSON.stringify(
            client
                .getQueryCache()
                .getAll()
                .map((q) => q.state.data),
        ),
    ).not.toContain(secret);
    expect(client.getMutationCache().getAll()).toHaveLength(0);
    expect(JSON.stringify(dom.localStorage)).not.toContain(secret);
    await click("关闭");
    await settle();
    expect(document.querySelector("textarea")?.value).not.toBe(secret);
});
test("account switching discards a delayed create response", async () => {
    let resolve!: (value: unknown) => void;
    post.mockImplementation(
        () =>
            new Promise((done) => {
                resolve = done;
            }),
    );
    await render();
    await create();
    expect(post).toHaveBeenCalledTimes(1);
    await act(async () => account("user-b"));
    await act(async () => resolve({ key: item, secret }));
    await settle();
    expect(document.querySelector("textarea")?.value).not.toBe(secret);
    expect(client.getQueryData(["external-api-keys", "user-b"])).toEqual([]);
});
test("revoke requires confirmation and failures remain visible", async () => {
    get.mockResolvedValue([item]);
    remove.mockImplementationOnce(async () => {
        throw new Error("Revoke failed");
    });
    await render();
    await click("撤销密钥", host);
    expect(remove).not.toHaveBeenCalled();
    await click("撤销密钥", document.querySelector('[role="dialog"]')!);
    expect(document.body.textContent).toContain("Revoke failed");
    expect(document.body.textContent).toContain("Agent");
    await click("撤销密钥", document.querySelector('[role="dialog"]')!);
    expect(remove).toHaveBeenCalledWith("/external-api-keys/key-a");
});
test("loading failures offer retry instead of an empty success state", async () => {
    get.mockImplementationOnce(async () => {
        throw new Error("offline");
    });
    await render();
    expect(host.textContent).toContain("无法加载密钥列表");
    get.mockResolvedValue([]);
    await click("重试", host);
    expect(host.textContent).toContain("尚未创建密钥");
});

test("scope labels preserve resource names despite colon namespace syntax in both languages", async () => {
    const previous = i18n.language;
    try {
        await i18n.changeLanguage("zh-CN");
        await render();
        await click("创建密钥", host);
        for (const label of ["查看模型", "查询任务", "发起生成", "上传素材", "查询余额", "查询充值订单", "创建充值订单"]) expect(document.body.textContent).toContain(label);
        await act(async () => {
            await i18n.changeLanguage("en-US");
        });
        const labels = [...document.querySelectorAll(".ant-checkbox-wrapper")].map((node) => node.textContent?.trim());
        expect(labels).toHaveLength(7);
        expect(new Set(labels).size).toBe(7);
        expect(labels).not.toContain("read");
        expect(labels).not.toContain("write");
        expect(post).not.toHaveBeenCalled();
    } finally {
        await act(async () => {
            await i18n.changeLanguage(previous);
        });
    }
});
