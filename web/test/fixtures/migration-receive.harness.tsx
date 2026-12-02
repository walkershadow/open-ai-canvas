import { afterAll, expect, spyOn, test } from "bun:test";
import { Window } from "happy-dom";

const dom = new Window({ url: "http://localhost/migrations/receive" });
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
    MouseEvent: dom.MouseEvent,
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
const { MemoryRouter } = await import("react-router");
const { App, ConfigProvider } = await import("antd");
const { default: Page } = await import("../../src/pages/migrations/receive-page");
const { useUserStore } = await import("../../src/stores/use-user-store");
const { http } = await import("../../src/services/api/request");

afterAll(() => {
    dom.happyDOM.abort();
    for (const [key, value] of originals) value ? Object.defineProperty(globalThis, key, value) : Reflect.deleteProperty(globalThis, key);
});

test("real receiving page requires explicit confirmation and clears code after account change", async () => {
    const calls: string[] = [];
    const post = spyOn(http, "post").mockImplementation(async (path) => {
        calls.push(path);
        if (path.endsWith("/preview")) return { migrationId: "handoff", sourceLabel: "Legacy account", sourceUserId: "source", destinationUserId: "target", expiresAt: "2099-01-01T00:00:00Z" };
        return { migrationId: "handoff", code: "synthetic-code", expiresAt: "2099-01-01T00:00:00Z" };
    });
    const previous = useUserStore.getState().user;
    useUserStore.setState({ user: { id: "target", username: "target", displayName: "Receiving user", role: "user", status: "active" } });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
        await act(async () => {
            root.render(
                <MemoryRouter initialEntries={["/migrations/receive?intent=test-intent"]}>
                    <ConfigProvider theme={{ token: { motion: false } }}>
                        <App>
                            <Page />
                        </App>
                    </ConfigProvider>
                </MemoryRouter>,
            );
        });
        await act(async () => {
            await new Promise((r) => setTimeout(r, 30));
        });
        expect(host.textContent).toContain("Legacy account");
        expect(host.textContent).toContain("Receiving user");
        expect(calls).toEqual(["/wallet/migration-handoff/preview"]);
        const confirm = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Confirm and get code"))!;
        await act(async () => {
            confirm.click();
        });
        expect(calls).toEqual(["/wallet/migration-handoff/preview", "/wallet/migration-handoff/confirm"]);
        expect(host.querySelector("textarea")?.value).toBe("synthetic-code");
        await act(async () => {
            useUserStore.setState({ user: null });
        });
        expect(host.querySelector("textarea")).toBeNull();
    } finally {
        await act(async () => root.unmount());
        host.remove();
        post.mockRestore();
        useUserStore.setState({ user: previous });
    }
});
