import { assertCurrentUserSession, captureUserSession } from "@/lib/user-scope";
import { getResourceUploadStatus, ResourceUploadError, uploadResourceFile } from "@/services/api/resources";

// Content identity survives reselecting the file after an uncertain response.
// The backend scopes the digest to the authenticated workspace owner.
export async function uploadReferenceFile(file: File, kind: "image" | "video" | "audio", onProgress?: (uploaded: number, total: number) => void) {
    const session = captureUserSession();
    const expectedUserId = session.scope;
    const chunks: number[] = [];
    for (let offset = 0; offset < file.size; offset += 4 * 1024 * 1024) {
        assertCurrentUserSession(session);
        const part = await file.slice(offset, offset + 4 * 1024 * 1024).arrayBuffer();
        chunks.push(...new Uint8Array(await crypto.subtle.digest("SHA-256", part)));
    }
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(chunks));
    const idempotencyKey = `reference-v1:${kind}:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
    const meta = { idempotencyKey, expectedUserId, signal: session.signal, fileName: file.name };
    const deadline = Date.now() + 600_000;
    let attempted = false;
    let lastError: unknown;
    while (Date.now() < deadline) {
        assertCurrentUserSession(session);
        const { resource } = await getResourceUploadStatus(meta);
        assertCurrentUserSession(session);
        if (resource?.status === "ready") return resource;
        if (resource?.status === "deleted") throw new Error("This resource was deleted. Please refresh the page.");
        if (!attempted && (!resource || resource.status === "failed")) {
            attempted = true;
            try {
                const uploaded = await uploadResourceFile(file, kind, meta, onProgress);
                assertCurrentUserSession(session);
                return uploaded;
            } catch (error) {
                if (error instanceof DOMException && error.name === "AbortError") throw error;
                // A competing upload can reserve the same identity after our
                // lookup. Its 409 must recover that record, not fail permanently.
                if (error instanceof ResourceUploadError && error.permanent && error.status !== 409) throw error;
                lastError = error;
            }
        } else if (resource?.status === "failed" || (!resource && attempted)) {
            throw lastError || new Error("Upload failed. Select the same file to retry safely.");
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    throw new Error("Upload is still being saved. Select the same file to recover its status; it will not be saved twice.");
}
