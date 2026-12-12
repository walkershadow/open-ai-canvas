import { expect, test } from "bun:test";
import { taskEditDraft } from "@/lib/canvas/task-edit-draft";
import type { AiConfig } from "@/stores/use-config-store";
import type { GenerationTask } from "@/services/api/task-center";
import type { ModelCatalogResponse } from "@/services/api/logical-models";

const config = { channels: [{ id: "public", models: ["video-model"], enabled: true }] } as AiConfig;
const catalog = { channels: [{ id: "public", models: [{ id: "MODEL_1", modelKey: "video-model", available: true, capability: "video" }] }] } as ModelCatalogResponse;
const task = {
    id: "old-task",
    type: "canvas_video",
    status: "succeeded",
    model: "MODEL_1",
    prompt: "Edit this prompt",
    operation: "image_to_video",
    inputJson: JSON.stringify({ editable: { complete: true, parameters: { videoSeconds: "10", size: "9:16", vquality: "720p", apiKey: "must-not-copy" }, references: [{ kind: "image", storageKey: "resource:ref-1", width: 720, height: 1280 }] } }),
} as GenerationTask;

test("API task becomes an idle editable draft with original inputs, no execution or credentials", () => {
    const draft = taskEditDraft(task, config, catalog);
    const node = draft.nodes[1];
    expect(draft.nodes[0].metadata?.storageKey).toBe("resource:ref-1");
    expect(node.metadata?.generationSpec?.prompt).toBe(task.prompt);
    expect(node.metadata?.generationSpec?.options).toMatchObject({ durationSeconds: 10, size: "9:16", resolution: "720p" });
    expect(node.metadata?.references).toEqual([draft.nodes[0].id]);
    expect(node.metadata?.status).toBe("idle");
    expect(node.metadata?.taskId).toBeUndefined();
    expect(JSON.stringify(draft)).not.toContain("must-not-copy");
});

test("missing inputs and unavailable models cannot silently produce a different request", () => {
    expect(() => taskEditDraft({ ...task, inputJson: "{}" }, config, catalog)).toThrow();
    expect(() => taskEditDraft(task, config, { ...catalog, channels: [] })).toThrow();
    expect(() => taskEditDraft({ ...task, operation: "inpaint" }, config, catalog)).toThrow();
});
