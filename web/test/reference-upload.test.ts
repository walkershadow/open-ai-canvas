import { expect, test } from "bun:test";
import axios from "axios";
import { apiClient } from "@/services/api/request";
import { uploadReferenceFile } from "@/services/reference-upload";
import { getActiveUserScope, setActiveUserScope } from "@/lib/user-scope";

test("a concurrent upload winning the reservation is recovered after 409", async () => {
    const adapter = apiClient.defaults.adapter;
    let uploads = 0;
    try {
        apiClient.defaults.adapter = async (config) => {
            if (config.method === "post") {
                uploads++;
                throw new axios.AxiosError("Conflict", "ERR_BAD_REQUEST", config, undefined, { data: { code: 409, msg: "Upload in progress" }, status: 409, statusText: "Conflict", headers: {}, config });
            }
            return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { resource: uploads ? { id: "concurrent-winner", status: "ready" } : null } } };
        };
        expect((await uploadReferenceFile(new File(["concurrent"], "reference.png"), "image")).id).toBe("concurrent-winner");
        expect(uploads).toBe(1);
    } finally {
        apiClient.defaults.adapter = adapter;
    }
});

test("pending uploads are polled without another write", async () => {
    const adapter = apiClient.defaults.adapter;
    let reads = 0;
    try {
        apiClient.defaults.adapter = async (config) => {
            expect(config.method).toBe("get");
            return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { resource: { id: "pending", status: ++reads === 1 ? "pending" : "ready" } } } };
        };
        expect((await uploadReferenceFile(new File(["pending bytes"], "reference.png"), "image")).id).toBe("pending");
        expect(reads).toBe(2);
    } finally {
        apiClient.defaults.adapter = adapter;
    }
});

test("account switching during recovery cannot return another session's resource", async () => {
    const adapter = apiClient.defaults.adapter;
    const scope = getActiveUserScope();
    try {
        apiClient.defaults.adapter = async (config) => {
            setActiveUserScope("other-upload-account");
            return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { resource: { id: "old-session", status: "ready" } } } };
        };
        await expect(uploadReferenceFile(new File(["bytes"], "reference.png"), "image")).rejects.toMatchObject({ name: "AbortError" });
    } finally {
        apiClient.defaults.adapter = adapter;
        setActiveUserScope(scope);
    }
});

test("504 after storage is recovered and reselecting identical bytes never uploads again", async () => {
    const adapter = apiClient.defaults.adapter;
    let saved = false;
    let uploads = 0;
    const keys: unknown[] = [];
    try {
        apiClient.defaults.adapter = async (config) => {
            keys.push(config.headers.get("X-Idempotency-Key"));
            if (config.method === "post") {
                uploads++;
                saved = true;
                throw new axios.AxiosError("Gateway Timeout", "ERR_BAD_RESPONSE", config, undefined, { data: "", status: 504, statusText: "Gateway Timeout", headers: {}, config });
            }
            return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { resource: saved ? { id: "stored", status: "ready" } : null } } };
        };
        const first = await uploadReferenceFile(new File(["same bytes"], "reference.png"), "image");
        const second = await uploadReferenceFile(new File(["same bytes"], "renamed.png"), "image");
        expect(first.id).toBe("stored");
        expect(second.id).toBe(first.id);
        expect(uploads).toBe(1);
        expect(new Set(keys).size).toBe(1);
    } finally {
        apiClient.defaults.adapter = adapter;
    }
});

test("permanent rejection is not retried or disguised as pending storage", async () => {
    const adapter = apiClient.defaults.adapter;
    let uploads = 0;
    try {
        apiClient.defaults.adapter = async (config) => {
            if (config.method === "post") {
                uploads++;
                throw new axios.AxiosError("Forbidden", "ERR_BAD_REQUEST", config, undefined, { data: { code: 403, msg: "Forbidden" }, status: 403, statusText: "Forbidden", headers: {}, config });
            }
            return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { resource: null } } };
        };
        await expect(uploadReferenceFile(new File(["bytes"], "reference.png"), "image")).rejects.toMatchObject({ permanent: true });
        expect(uploads).toBe(1);
    } finally {
        apiClient.defaults.adapter = adapter;
    }
});
