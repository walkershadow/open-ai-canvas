import { translate as translateStudio } from "@/i18n";
import { App, Button, Form, Input } from "antd";
import { AppDrawer } from "@/components/ui/product/app-drawer";
import { Select } from "@/components/ui/base/select";
import { Switch } from "@/components/ui/base/switch";
import { Minus, Plus, Save, PenLine } from "lucide-react";
import { useEffect, useState } from "react";

import { fallbackSkillCategories } from "@/pages/skills/skill-catalog";
import { generateSkillDraft } from "@/lib/canvas/skill-drafting";
import { navigateToSettings } from "@/lib/settings-navigation";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import { createSkill, updateSkill, type Skill, type SkillMutationInput, type SkillShowcaseMedia } from "@/services/api/skills";

type SkillFormValues = Omit<SkillMutationInput, "isPrivate"> & { is_public: boolean };

/** 后台基本信息：不含正文和公开状态。 */
export type SkillInfoInput = Omit<SkillMutationInput, "instruction" | "isPrivate">;

const HTTP_URL_PATTERN = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

/**
 * admin 存在时为后台模式：只改基本信息（不显示正文、公开状态和 AI 起草），保存走管理员接口。
 * 正文与附属文件统一在技能工作台修改。
 */
export function SkillEditorDrawer({
    open,
    skill,
    onClose,
    onSaved,
    admin,
}: {
    open: boolean;
    skill: Skill | null;
    onClose: () => void;
    onSaved: (skill: Skill) => void;
    admin?: { save: (skillId: string, input: SkillInfoInput) => Promise<{ skill: Skill }> };
}) {
    const { message, modal } = App.useApp();
    const [form] = Form.useForm<SkillFormValues>();
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [draftIdea, setDraftIdea] = useState("");
    const [drafting, setDrafting] = useState(false);
    const effectiveConfig = useEffectiveConfig();
    const isPackageSkill = Boolean(skill && skill.sourceType !== "markdown" && skill.sourceType !== "builtin" && skill.sourceType !== "");
    const infoOnly = Boolean(admin);
    const initialMarkdownUrl = skill?.markdownUrl || skill?.sourceUrl || "";
    // 内置技能的 markdownUrl 是包内相对路径；后台未改动时原样保留，不按外链校验。
    const markdownUrlRules = admin
        ? [{ validator: (_: unknown, value?: string) => (!value || value === initialMarkdownUrl || HTTP_URL_PATTERN.test(value) ? Promise.resolve() : Promise.reject(new Error(translateStudio("studioCopy.s6a7c1a0a3a3e")))) }]
        : [{ type: "url" as const, message: translateStudio("studioCopy.s6a7c1a0a3a3e") }];

    useEffect(() => {
        if (!open) return;
        form.setFieldsValue({
            skillName: skill?.skillName || "",
            description: skill?.description || "",
            instruction: skill?.instruction || "",
            tag: skill?.tag || "creative",
            is_public: skill ? !skill.isPrivate : false,
            markdownUrl: skill?.markdownUrl || skill?.sourceUrl || "",
            showcaseMedia: skill?.showcaseMedia || [],
            extraInfo: skill?.extraInfo || "",
        });
        setDirty(false);
    }, [form, open, skill]);

    const requestClose = () => {
        if (!dirty) {
            onClose();
            return;
        }
        modal.confirm({
            title: translateStudio("studioCopy.s01aeaa37eede"),
            content: translateStudio("studioCopy.s8e60178729eb"),
            okText: translateStudio("studioCopy.s9b7824cefa1e"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("account.settings.prompts.switchCancel"),
            onOk: onClose,
        });
    };

    const submit = async (values: SkillFormValues) => {
        setSaving(true);
        try {
            const input: SkillMutationInput = {
                skillName: values.skillName,
                description: values.description,
                instruction: values.instruction || "",
                tag: values.tag,
                isPrivate: !values.is_public,
                markdownUrl: values.markdownUrl || "",
                showcaseMedia: (values.showcaseMedia || []).map((item) => ({ ...item, showcaseUri: item.showcaseUri || "" })),
                extraInfo: values.extraInfo || "",
            };
            const result =
                admin && skill
                    ? await admin.save(skill.skillId, { skillName: input.skillName, description: input.description, tag: input.tag, markdownUrl: input.markdownUrl, showcaseMedia: input.showcaseMedia, extraInfo: input.extraInfo })
                    : skill
                      ? await updateSkill(skill.skillId, input)
                      : await createSkill(input);
            setDirty(false);
            message.success(skill ? translateStudio("studioCopy.sefe5ab9ffa37") : translateStudio("studioCopy.saa3ee5405434"));
            onSaved(result.skill);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s4a235e396703"));
        } finally {
            setSaving(false);
        }
    };

    const draftFromIdea = async () => {
        const idea = draftIdea.trim();
        if (!idea) {
            message.warning(translateStudio("studioCopy.sc8a2210025ba"));
            return;
        }
        if (!useConfigStore.getState().isAiConfigReady(effectiveConfig, effectiveConfig.model)) {
            message.info(translateStudio("studioCopy.s6ab77fd90c55"));
            navigateToSettings({ section: "models", continueCreation: true });
            return;
        }
        setDrafting(true);
        try {
            const draft = await generateSkillDraft(idea, effectiveConfig);
            form.setFieldsValue({
                skillName: draft.skillName || "",
                description: draft.description || "",
                instruction: draft.instruction || "",
                ...(draft.tag ? { tag: draft.tag } : {}),
            });
            setDirty(true);
            message.success(translateStudio("studioCopy.s1472cb78cd0a"));
        } catch (error) {
            message.error(error instanceof Error ? translateStudio("studioCopy.s264d422cf3af", { p0: error.message }) : translateStudio("studioCopy.s21fc6c5444cd"));
        } finally {
            setDrafting(false);
        }
    };

    return (
        <AppDrawer
            className={admin ? "library-drawer admin-drawer-panel" : "library-drawer"}
            rootClassName={admin ? "admin-drawer" : undefined}
            open={open}
            size={720}
            mask={{ closable: !dirty }}
            title={admin ? translateStudio("studioCopy.sd7821b038923") : skill ? translateStudio("studioCopy.s149fb4a102a3") : translateStudio("studioCopy.s04bcc5bd9b5e")}
            onClose={requestClose}
            extra={
                <Button type="primary" loading={saving} icon={<Save className="size-4" />} onClick={() => form.submit()}>
                    {translateStudio("studioCopy.sc6b2eecaf242")}
                </Button>
            }
        >
            {infoOnly ? (
                <div className="mb-4 rounded-xl border bg-foreground/[.02] p-3 text-sm leading-6 text-foreground/58">{adminInfoNotice(skill)}</div>
            ) : !isPackageSkill ? (
                <div className="mb-4 rounded-xl border bg-foreground/[.02] p-3">
                    <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                        <PenLine className="size-4" />
                        {translateStudio("studioCopy.s911e1c58e3c8")}
                        <span className="font-normal text-foreground/45">{translateStudio("studioCopy.s97c7ed52ff5c")}</span>
                    </div>
                    <Input.TextArea value={draftIdea} onChange={(event) => setDraftIdea(event.target.value)} autoSize={{ minRows: 3, maxRows: 6 }} maxLength={2000} showCount disabled={drafting} placeholder={translateStudio("studioCopy.s4e78207c4980")} />
                    <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-xs text-foreground/45">{translateStudio("studioCopy.sc2aa2561200d")}</span>
                        <Button type="primary" loading={drafting} disabled={!draftIdea.trim()} icon={<PenLine className="size-4" />} onClick={() => void draftFromIdea()}>
                            {translateStudio("studioCopy.sb04ba5990f87")}
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="mb-4 rounded-xl border bg-foreground/[.02] p-3 text-sm leading-6 text-foreground/58">{translateStudio("studioCopy.sdbc411091991")}</div>
            )}
            <Form form={form} layout="vertical" requiredMark="optional" onFinish={submit} onValuesChange={() => setDirty(true)}>
                <div className="grid gap-x-4 sm:grid-cols-2">
                    <Form.Item
                        name="skillName"
                        label={translateStudio("studioCopy.s939f41f5c276")}
                        rules={[
                            { required: true, message: translateStudio("studioCopy.s9f9ff2aef28a") },
                            { max: 80, message: translateStudio("studioCopy.s09ea78920fe4") },
                        ]}
                    >
                        <Input maxLength={80} showCount placeholder={translateStudio("studioCopy.scb9865a24216")} autoComplete="off" />
                    </Form.Item>
                    <Form.Item name="tag" label={translateStudio("studioCopy.s63443790ce09")} rules={[{ required: true, message: translateStudio("studioCopy.sdae2cf45c8b6") }]}>
                        <Select options={fallbackSkillCategories.map(({ value, label }) => ({ value, label }))} />
                    </Form.Item>
                </div>

                <Form.Item
                    name="description"
                    label={translateStudio("studioCopy.s549b78fa50af")}
                    rules={[
                        { required: true, message: translateStudio("studioCopy.s71a4e73240ee") },
                        { max: 500, message: translateStudio("studioCopy.s06e754381f60") },
                    ]}
                >
                    <Input.TextArea autoSize={{ minRows: 3, maxRows: 6 }} maxLength={500} showCount placeholder={translateStudio("studioCopy.s147bd6aa9f5e")} />
                </Form.Item>

                {!isPackageSkill && !infoOnly ? (
                    <Form.Item
                        name="instruction"
                        label={translateStudio("studioCopy.s4883034623cc")}
                        rules={[
                            { required: true, message: translateStudio("studioCopy.sf9dc1ae51104") },
                            { max: 100000, message: translateStudio("studioCopy.s071e6c913159") },
                        ]}
                        extra={translateStudio("studioCopy.s690d53ec6b58")}
                    >
                        <Input.TextArea className="font-mono text-xs leading-5" autoSize={{ minRows: 14, maxRows: 28 }} maxLength={100000} showCount placeholder={translateStudio("studioCopy.s71ce4837ec74")} />
                    </Form.Item>
                ) : null}

                <div className={infoOnly ? "grid gap-x-4" : "grid gap-x-4 sm:grid-cols-[minmax(0,1fr)_180px]"}>
                    <Form.Item name="markdownUrl" label={isPackageSkill ? translateStudio("studioCopy.s27284d95287f") : translateStudio("studioCopy.s6b4908fc9ef2")} rules={markdownUrlRules}>
                        <Input type="url" inputMode="url" spellCheck={false} placeholder="https://example.com/SKILL.md" />
                    </Form.Item>
                    {!infoOnly ? (
                        <Form.Item name="is_public" label={translateStudio("studioCopy.s853a55f3eea0")} valuePropName="checked" extra={translateStudio("studioCopy.s3449ea58e50e")}>
                            <Switch checkedChildren={translateStudio("studioCopy.s7a73baf0ce9a")} unCheckedChildren={translateStudio("studioCopy.s94df451074d7")} />
                        </Form.Item>
                    ) : null}
                </div>

                <Form.List name="showcaseMedia">
                    {(fields, { add, remove }) => (
                        <section aria-labelledby="skill-media-title">
                            <div className="mb-3 flex items-center justify-between">
                                <div>
                                    <h3 id="skill-media-title" className="text-sm font-medium">
                                        {translateStudio("studioCopy.sa44d1492c6a5")}
                                    </h3>
                                    <p className="mt-1 text-xs text-foreground/50">{translateStudio("studioCopy.sa7b2f345389e")}</p>
                                </div>
                                <Button disabled={fields.length >= 8} icon={<Plus className="size-4" />} onClick={() => add(emptyMedia())}>
                                    {translateStudio("studioCopy.sb1f7b04f705b")}
                                </Button>
                            </div>
                            <div className="space-y-2">
                                {fields.map((field) => (
                                    <div key={field.key} className="grid grid-cols-[112px_minmax(0,1fr)_36px] gap-2">
                                        <Form.Item {...field} name={[field.name, "type"]} className="mb-0" rules={[{ required: true, message: translateStudio("studioCopy.sd16388bd5c75") }]}>
                                            <Select
                                                options={[
                                                    { value: "image", label: translateStudio("studioCopy.sd24c10d37db0") },
                                                    { value: "video", label: translateStudio("studioCopy.sc20f7618d330") },
                                                ]}
                                            />
                                        </Form.Item>
                                        <Form.Item
                                            {...field}
                                            name={[field.name, "showcaseUrl"]}
                                            className="mb-0"
                                            rules={[
                                                { required: true, message: translateStudio("studioCopy.sd56b879a68f7") },
                                                { type: "url", message: translateStudio("studioCopy.s651be54e0e54") },
                                            ]}
                                        >
                                            <Input type="url" inputMode="url" spellCheck={false} placeholder="https://example.com/media" />
                                        </Form.Item>
                                        <Button aria-label={translateStudio("studioCopy.s4ca02937279a")} title={translateStudio("studioCopy.s4ca02937279a")} icon={<Minus className="size-4" />} onClick={() => remove(field.name)} />
                                        <Form.Item {...field} name={[field.name, "showcaseUri"]} hidden>
                                            <Input />
                                        </Form.Item>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                </Form.List>

                <Form.Item name="extraInfo" label={translateStudio("studioCopy.sdbf4d7a56557")} className="mt-5" rules={[{ max: 2000, message: translateStudio("studioCopy.s943b35b81bdd") }]}>
                    <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={2000} showCount placeholder={translateStudio("studioCopy.s0005c0f3c9d7")} />
                </Form.Item>
            </Form>
        </AppDrawer>
    );
}

function adminInfoNotice(skill: Skill | null) {
    const base = translateStudio("studioCopy.s13e1edba5152");
    if (skill?.sourceType === "builtin") return translateStudio("studioCopy.sf2af29e93fa3", { p0: base });
    if (skill?.sourceType === "github") return translateStudio("studioCopy.s8d0d578653fb", { p0: base });
    return base;
}

function emptyMedia(): SkillShowcaseMedia {
    return { type: "image", showcaseUri: "", showcaseUrl: "" };
}
