import { translate as translateStudio } from "@/i18n";
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { App, Button, Input, InputNumber } from "antd";
import { AlertCircle, Check, Pencil, Plus, Shirt, Trash2, X, Play, Upload, Library } from "lucide-react";

import { addDramaCastLook, deleteDramaCastLook, updateDramaCastLook, regenerateDramaCast, setDramaCastImage, updateDramaCast, type DramaCast, type DramaCastImageStyle } from "@/services/api/drama";
import { CanvasImagePreview } from "@/components/canvas/canvas-image-preview";
import { CastImageFields, type CastImageFieldsValue } from "./cast-image-fields";
import { uploadResourceFile } from "@/services/api/resources";
import { CastLibraryPicker } from "./cast-library-picker";

import { mediaBusy, MediaThumb } from "../drama-shared";

const MAX_LOOKS = 6;
type LookInput = DramaCastImageStyle & { lookName: string; appearance: string; imagePrompt: string; fromChapter?: number; toChapter?: number };

function chapterLabel(from?: number, to?: number) {
    if (from && to) return translateStudio("studioCopy.s19cd2d2a5126", { p0: from, p1: to });
    if (from) return translateStudio("studioCopy.s5c016b38df22", { p0: from });
    if (to) return translateStudio("studioCopy.sa19425e4deed", { p0: to });
    return translateStudio("studioCopy.s7a91a852d375");
}

/** 一套造型的编辑表单（新增或修改共用）。 */
function LookForm({ projectId, initial, submitting, onCancel, onSubmit }: { projectId: string; initial?: DramaCast; submitting: boolean; onCancel: () => void; onSubmit: (value: LookInput) => void }) {
    const [name, setName] = useState(initial?.lookName || "");
    const [appearance, setAppearance] = useState(initial?.appearance || "");
    const [imageFields, setImageFields] = useState<CastImageFieldsValue>({
        imagePrompt: initial?.imagePrompt || "",
        imageStyleId: initial?.imageStyleId || "",
        imageStyleName: initial?.imageStyleName || "",
        imageStylePrompt: initial?.imageStylePrompt || "",
    });
    const [from, setFrom] = useState<number | null>(initial?.lookFromChapter || null);
    const [to, setTo] = useState<number | null>(initial?.lookToChapter || null);
    const valid = name.trim() && appearance.trim();
    return (
        <div className="drama-look-form">
            <Input value={name} maxLength={60} placeholder={translateStudio("studioCopy.sb112a3329a5b")} aria-label={translateStudio("studioCopy.s6c1622f1d791")} onChange={(event) => setName(event.target.value)} />
            <Input.TextArea
                value={appearance}
                maxLength={1000}
                autoSize={{ minRows: 2, maxRows: 5 }}
                placeholder={translateStudio("studioCopy.s53e192ade07f")}
                aria-label={translateStudio("studioCopy.s956d263c0961")}
                onChange={(event) => setAppearance(event.target.value)}
            />
            <CastImageFields projectId={projectId} castId={initial?.id} appearance={appearance} value={imageFields} disabled={submitting} onChange={(patch) => setImageFields((current) => ({ ...current, ...patch }))} />
            <small>{translateStudio("studioCopy.s9266b550bf4e")}</small>
            <div className="drama-look-form-range">
                <span>{translateStudio("studioCopy.s2d4d8c540ceb")}</span>
                <InputNumber size="small" min={0} precision={0} value={from} placeholder={translateStudio("studioCopy.s0d7a3e72696a")} aria-label={translateStudio("studioCopy.s0d7a3e72696a")} onChange={(value) => setFrom(value)} />
                <span>{translateStudio("studioCopy.s65edbf9f1c67")}</span>
                <InputNumber size="small" min={0} precision={0} value={to} placeholder={translateStudio("studioCopy.s64ca7b6d0bc7")} aria-label={translateStudio("studioCopy.s64ca7b6d0bc7")} onChange={(value) => setTo(value)} />
                <small>{translateStudio("studioCopy.s220a1b5de1de")}</small>
            </div>
            <div className="drama-look-form-actions">
                <Button size="small" icon={<X className="size-3.5" />} onClick={onCancel}>
                    {translateStudio("studioCopy.s2cd0f3be8738")}
                </Button>
                <Button
                    size="small"
                    type="primary"
                    icon={<Check className="size-3.5" />}
                    loading={submitting}
                    disabled={!valid}
                    onClick={() => onSubmit({ ...imageFields, lookName: name.trim(), appearance: appearance.trim(), imagePrompt: (imageFields.imagePrompt || "").trim(), fromChapter: from ?? 0, toChapter: to ?? 0 })}
                >
                    {translateStudio("studioCopy.s4a1edb18155e")}
                </Button>
            </div>
        </div>
    );
}

/**
 * 角色造型（多妆造）：一个角色可有多套造型（如散修 / 外门弟子 / 内门弟子 / 长老），每套有自己的外观与参考图，
 * 以角色本体参考图为底图生成以保持同一张脸。写剧本时按本集章节选默认造型，AI 也会按剧情在镜头里换造型。
 */
export function CastLooks({ projectId, character, looks, restyle, onChanged }: { projectId: string; character: DramaCast; looks: DramaCast[]; restyle: boolean; onChanged: () => void }) {
    const { message, modal } = App.useApp();
    const [adding, setAdding] = useState(false);
    const [editingId, setEditingId] = useState<string>();
    const [libraryLook, setLibraryLook] = useState<DramaCast>();
    const [previewLook, setPreviewLook] = useState<DramaCast>();
    const fileRef = useRef<HTMLInputElement>(null);
    const uploadLookRef = useRef<DramaCast | undefined>(undefined);
    const done = (text: string, affected?: number) => {
        message.success(affected ? translateStudio("studioCopy.s76baa0f0a150", { p0: text, p1: affected }) : text);
        setAdding(false);
        setEditingId(undefined);
        onChanged();
    };
    const add = useMutation({
        mutationFn: (value: LookInput) => addDramaCastLook(projectId, character.id, value),
        onSuccess: () => done(translateStudio("studioCopy.sb62e81b38743")),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s2ca15f1e2bb7")),
    });
    const update = useMutation({
        mutationFn: ({ id, value }: { id: string; value: LookInput }) => updateDramaCastLook(projectId, id, { ...value, restyleSegments: restyle }),
        onSuccess: (result) => done(translateStudio("studioCopy.sf66508cf521b"), result.affectedSegments),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sec99e5c45d64")),
    });
    const remove = useMutation({
        mutationFn: (id: string) => deleteDramaCastLook(projectId, id, restyle),
        onSuccess: (result) => done(translateStudio("studioCopy.sf8291b06fb4d"), result.affectedSegments),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sc228558cf257")),
    });
    const generate = useMutation({
        mutationFn: async (look: DramaCast) => {
            if (look.locked) await updateDramaCast(projectId, look.id, { locked: false });
            return regenerateDramaCast(projectId, look.id, restyle);
        },
        onSuccess: (result) => done(translateStudio("studioCopy.se0ea9be2559f"), result.affectedSegments),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s470f92db3d64")),
    });
    const upload = useMutation({
        mutationFn: async ({ look, file }: { look: DramaCast; file: File }) => {
            const resource = await uploadResourceFile(file, "image", { fileName: file.name });
            return setDramaCastImage(projectId, look.id, resource.id, restyle);
        },
        onSuccess: (result) => done(translateStudio("studioCopy.s243287ec79c5"), result.affectedSegments),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("library.assets.batch.uploadFailed")),
    });
    const busy = add.isPending || update.isPending || remove.isPending || generate.isPending || upload.isPending;
    return (
        <div className="drama-field">
            <div className="drama-field-label">
                <span>{translateStudio("studioCopy.se02a055a1d86")}</span>
                <small>
                    {translateStudio("studioCopy.s19bec91ef989")}
                    {MAX_LOOKS}
                    {translateStudio("studioCopy.s902a53d07aab")}
                    {looks.length}/{MAX_LOOKS}）
                </small>
            </div>
            <div className="drama-looks">
                {looks.map((look) =>
                    editingId === look.id ? (
                        <LookForm projectId={projectId} key={look.id} initial={look} submitting={update.isPending} onCancel={() => setEditingId(undefined)} onSubmit={(value) => update.mutate({ id: look.id, value })} />
                    ) : (
                        <div key={look.id} className="drama-look-item">
                            <div className="drama-look">
                                <button
                                    type="button"
                                    className="drama-look-thumb"
                                    disabled={!look.imageResourceId}
                                    aria-label={translateStudio("studioCopy.s30155f06f3f0", { p0: look.lookName || translateStudio("studioCopy.s345897933b2d") })}
                                    onClick={() => setPreviewLook(look)}
                                >
                                    {look.imageResourceId ? <MediaThumb resourceId={look.imageResourceId} alt={look.lookName || translateStudio("studioCopy.s345897933b2d")} /> : <Shirt className="size-4 opacity-40" />}
                                    {mediaBusy(look.imageStatus) ? <span className="drama-look-busy" aria-label={translateStudio("studioCopy.s8ffe34dc84c3")} /> : null}
                                    {look.imageStatus === "failed" ? <AlertCircle className="size-3.5 text-[var(--status-error)]" aria-label={translateStudio("studioCopy.s97a3666c8b9c")} /> : null}
                                </button>
                                <span className="drama-look-body">
                                    <b className="truncate">{look.lookName || translateStudio("studioCopy.s50ef161256d9")}</b>
                                    <small>{chapterLabel(look.lookFromChapter, look.lookToChapter)}</small>
                                    <small>
                                        {look.imageStatus === "draft"
                                            ? translateStudio("studioCopy.s79820fd6496e")
                                            : look.imageStatus === ""
                                              ? translateStudio("studioCopy.s50dee6d134b0")
                                              : look.imageStatus === "failed"
                                                ? translateStudio("studioCopy.see5880703179")
                                                : look.locked
                                                  ? translateStudio("studioCopy.sd39c736ffb2c")
                                                  : look.imagePrompt
                                                    ? translateStudio("studioCopy.sf1d3720d98f1")
                                                    : translateStudio("studioCopy.s3cce46b07324")}
                                    </small>
                                </span>
                                <span className="drama-look-actions">
                                    <Button
                                        size="small"
                                        type="primary"
                                        icon={<Play className="size-3.5" />}
                                        loading={generate.isPending && generate.variables?.id === look.id}
                                        disabled={busy || mediaBusy(look.imageStatus) || character.imageStatus !== "ready" || !character.imageResourceId}
                                        title={
                                            !character.imageResourceId || character.imageStatus !== "ready"
                                                ? translateStudio("studioCopy.s8784fc284e2c")
                                                : look.imageResourceId
                                                  ? translateStudio("studioCopy.s2b98bd1d8c7b")
                                                  : translateStudio("studioCopy.s76073a1a2816")
                                        }
                                        aria-label={translateStudio("studioCopy.scf3608fb339d", {
                                            p0: look.imageResourceId ? translateStudio("studioCopy.s3221a042ea36") : translateStudio("account.welcome.chapters.motion.label"),
                                            p1: look.lookName || "",
                                        })}
                                        onClick={() => {
                                            if (look.locked)
                                                modal.confirm({
                                                    title: translateStudio("studioCopy.sc153f16433fe"),
                                                    content: translateStudio("studioCopy.sdad6b867fe3b"),
                                                    okText: translateStudio("studioCopy.s20f0e5c849ca"),
                                                    cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                                                    onOk: () => generate.mutateAsync(look),
                                                });
                                            else generate.mutate(look);
                                        }}
                                    >
                                        {look.imageResourceId ? translateStudio("studioCopy.s3221a042ea36") : translateStudio("studioCopy.scf3b516f73cf")}
                                    </Button>
                                    <Button
                                        size="small"
                                        type="text"
                                        icon={<Pencil className="size-3.5" />}
                                        aria-label={translateStudio("studioCopy.sa52b3a59b42a", { p0: look.lookName })}
                                        disabled={busy || mediaBusy(look.imageStatus)}
                                        onClick={() => setEditingId(look.id)}
                                    />
                                    <Button size="small" type="text" icon={<Trash2 className="size-3.5" />} aria-label={translateStudio("studioCopy.s454a3c07869e", { p0: look.lookName })} disabled={busy} onClick={() => remove.mutate(look.id)} />
                                </span>
                            </div>
                            <div className="drama-look-form-actions">
                                <Button size="small" icon={<Library className="size-3.5" />} disabled={busy || mediaBusy(look.imageStatus)} onClick={() => setLibraryLook(look)}>
                                    {translateStudio("library.assets.page.title")}
                                </Button>
                                <Button
                                    size="small"
                                    icon={<Upload className="size-3.5" />}
                                    disabled={busy || mediaBusy(look.imageStatus)}
                                    onClick={() => {
                                        uploadLookRef.current = look;
                                        fileRef.current?.click();
                                    }}
                                >
                                    {translateStudio("studioCopy.s1ff093098056")}
                                </Button>
                            </div>
                        </div>
                    ),
                )}
                {adding ? (
                    <LookForm projectId={projectId} submitting={add.isPending} onCancel={() => setAdding(false)} onSubmit={(value) => add.mutate(value)} />
                ) : looks.length < MAX_LOOKS ? (
                    <Button size="small" icon={<Plus className="size-3.5" />} disabled={busy} onClick={() => setAdding(true)}>
                        {translateStudio("studioCopy.s959cb9de4e4b")}
                    </Button>
                ) : null}
            </div>
            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    const look = uploadLookRef.current;
                    if (!file || !look) return;
                    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
                        message.error(translateStudio("studioCopy.sb184df5bf195"));
                        return;
                    }
                    modal.confirm({
                        title: translateStudio("studioCopy.s163192bed557", { p0: look.lookName }),
                        content: translateStudio("studioCopy.s6e873e54f20d"),
                        okText: translateStudio("studioCopy.s4a1edb18155e"),
                        cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                        onOk: () => upload.mutateAsync({ look, file }),
                    });
                }}
            />
            {previewLook?.imageResourceId ? <CanvasImagePreview storageKey={`resource:${previewLook.imageResourceId}`} alt={previewLook.lookName || translateStudio("studioCopy.s345897933b2d")} onClose={() => setPreviewLook(undefined)} /> : null}
            {libraryLook ? (
                <CastLibraryPicker
                    open
                    cast={libraryLook}
                    onClose={() => setLibraryLook(undefined)}
                    onPick={async (resourceId) => {
                        const result = await setDramaCastImage(projectId, libraryLook.id, resourceId, restyle);
                        done(translateStudio("studioCopy.s243287ec79c5"), result.affectedSegments);
                    }}
                />
            ) : null}
        </div>
    );
}
