import { afterEach, expect, spyOn, test } from "bun:test";
import { Window } from "happy-dom";
import type { PaymentWebhook } from "../../src/services/api/payments";

const dom = new Window({ url: "http://localhost/admin/payments" });
for (const [key, value] of Object.entries({
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    HTMLElement: dom.HTMLElement,
    Element: dom.Element,
    Node: dom.Node,
    SVGElement: dom.SVGElement,
    ShadowRoot: dom.ShadowRoot,
    getComputedStyle: dom.getComputedStyle.bind(dom),
    IS_REACT_ACT_ENVIRONMENT: true,
})) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { act, useState } = await import("react");
const { createRoot } = await import("react-dom/client");
const { App, ConfigProvider } = await import("antd");
const { http } = await import("../../src/services/api/request");
const { StripeWebhookSettings } = await import("../../src/pages/admin/payments/stripe-webhook-settings");
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let put: ReturnType<typeof spyOn<typeof http, "put">>;
const base: PaymentWebhook = { url: "https://frameisle.example/api/payments/notify/stripe", revision: 0, configured: false };
function Harness({ initial }: { initial: PaymentWebhook }) {
    const [value, setValue] = useState(initial);
    return <StripeWebhookSettings value={value} onChange={setValue} />;
}
async function mount(initial: PaymentWebhook) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () =>
        root.render(
            <ConfigProvider theme={{ token: { motion: false } }}>
                <App>
                    <Harness initial={initial} />
                </App>
            </ConfigProvider>,
        ),
    );
}
function button(label: string) {
    const found = [...host.querySelectorAll("button")].find((x) => x.textContent?.trim() === label);
    expect(found).toBeDefined();
    return found!;
}
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    put.mockRestore();
});

test("导入不提交密钥，不改变 URL，清空密钥输入", async () => {
    put = spyOn(http, "put").mockResolvedValue({ webhook: { ...base, configured: true, revision: 1 } } as never);
    await mount(base);
    expect(host.textContent).toContain(base.url);
    await act(async () => button("初始化接收端").click());
    expect(put.mock.calls[0][0]).toBe("/admin/payments/stripe/webhook");
    expect(put.mock.calls[0][1]).toEqual({ revision: 0, action: "initialize", secret: "", overlapHours: 0 });
    expect(host.textContent).toContain("已配置（修订 1）");
    expect(host.textContent).toContain(base.url);
    expect((host.querySelector("input[type=password]") as HTMLInputElement).value).toBe("");
    expect(button("保存新密钥").disabled).toBe(true);
});

test("活动过渡禁用连续轮换，可独立撤销", async () => {
    put = spyOn(http, "put").mockResolvedValue({ webhook: { ...base, configured: true, revision: 3 } } as never);
    await mount({ ...base, configured: true, revision: 2, previousExpiresAt: "2070-01-01T08:00:00+08:00" });
    expect(host.textContent).toContain("2070-01-01T00:00:00.000Z");
    expect(button("保存新密钥").disabled).toBe(true);
    await act(async () => button("立即撤销过渡密钥").click());
    expect(put.mock.calls[0][1]).toMatchObject({ revision: 2, action: "revoke_previous" });
    expect(host.textContent).toContain("无有效过渡密钥");
});

test("轮换仅提交接收配置，成功后清空新密钥", async () => {
    put = spyOn(http, "put").mockResolvedValue({ webhook: { ...base, configured: true, revision: 2 } } as never);
    await mount({ ...base, configured: true, revision: 1 });
    const input = host.querySelector("input[type=password]") as HTMLInputElement;
    await act(async () => {
        Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, "value")!.set!.call(input, "whsec_synthetic_only");
        input.dispatchEvent(new dom.Event("input", { bubbles: true }));
    });
    expect(button("保存新密钥").disabled).toBe(false);
    await act(async () => button("保存新密钥").click());
    expect(put.mock.calls[0][1]).toEqual({ revision: 1, action: "rotate", secret: "whsec_synthetic_only", overlapHours: 0 });
    expect(input.value).toBe("");
    expect(host.textContent).toContain(base.url);
});

test("保存失败不显示成功状态且可重试", async () => {
    put = spyOn(http, "put").mockImplementation(async () => {
        throw new Error("fixture conflict");
    });
    await mount(base);
    await act(async () => button("初始化接收端").click());
    expect(host.textContent).toContain("尚未初始化");
    expect(button("初始化接收端").disabled).toBe(false);
});
