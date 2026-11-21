import { translate as translateStudio } from "@/i18n";
import { App, Button, Form, Input, Modal, Upload, type UploadFile } from "antd";
import { Select } from "@/components/ui/base/select";
import { Switch } from "@/components/ui/base/switch";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import { FileArchive, FileText, GitBranch, UploadCloud } from "lucide-react";
import { useEffect, useState } from "react";

import { fallbackSkillCategories } from "@/pages/skills/skill-catalog";
import { installGitHubSkill, installSkillUpload, type Skill } from "@/services/api/skills";

type InstallMode = "markdown" | "zip" | "github";

type InstallFormValues = {
    name?: string;
    description?: string;
    tag: string;
    is_public: boolean;
    url?: string;
    ref?: string;
    subdir?: string;
    autoUpdate: boolean;
};

const modeOptions = [
    {
        value: "markdown",
        label: (
            <span className="inline-flex items-center gap-2">
                <FileText className="size-3.5" />
                Markdown
            </span>
        ),
    },
    {
        value: "zip",
        label: (
            <span className="inline-flex items-center gap-2">
                <FileArchive className="size-3.5" />
                {translateStudio("studioCopy.sda6aac4d0fa9")}
            </span>
        ),
    },
    {
        value: "github",
        label: (
            <span className="inline-flex items-center gap-2">
                <GitBranch className="size-3.5" />
                GitHub
            </span>
        ),
    },
];

export function SkillInstallModal({ open, onClose, onInstalled, onManualCreate }: { open: boolean; onClose: () => void; onInstalled: (skill: Skill) => void; onManualCreate: () => void }) {
    const { message } = App.useApp();
    const [form] = Form.useForm<InstallFormValues>();
    const [mode, setMode] = useState<InstallMode>("markdown");
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [installing, setInstalling] = useState(false);

    useEffect(() => {
        if (!open) return;
        setMode("markdown");
        setFileList([]);
        form.setFieldsValue({ tag: "creative", is_public: false, autoUpdate: true, name: "", description: "", url: "", ref: "", subdir: "" });
    }, [form, open]);

    const install = async () => {
        const values = await form.validateFields();
        const file = fileList[0]?.originFileObj;
        if (mode !== "github" && !file) {
            message.warning(translateStudio("studioCopy.s71fa6f9ceacb", { p0: mode === "zip" ? translateStudio("studioCopy.sda6aac4d0fa9") : translateStudio("studioCopy.s3dcf3648be77") }));
            return;
        }
        setInstalling(true);
        try {
            const result =
                mode === "github"
                    ? await installGitHubSkill({
                          url: values.url || "",
                          ref: values.ref || undefined,
                          subdir: values.subdir || undefined,
                          tag: values.tag,
                          isPrivate: !values.is_public,
                          autoUpdate: values.autoUpdate,
                      })
                    : await installSkillUpload({
                          file: file as File,
                          sourceType: mode,
                          name: values.name || undefined,
                          description: values.description || undefined,
                          tag: values.tag,
                          isPrivate: !values.is_public,
                      });
            message.success(translateStudio("studioCopy.sc4e6a6e3fabe"));
            onInstalled(result.skill);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sfdb271ec3380"));
        } finally {
            setInstalling(false);
        }
    };

    return (
        <Modal
            className="skill-install-modal"
            open={open}
            width={680}
            destroyOnHidden
            mask={{ closable: !installing }}
            title={translateStudio("studioCopy.scb4e8a773d0e")}
            onCancel={onClose}
            footer={
                <div className="flex items-center justify-between gap-3">
                    <Button type="text" onClick={onManualCreate}>
                        {translateStudio("studioCopy.s912175fec8c2")}
                    </Button>
                    <div className="flex gap-2">
                        <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                        <Button type="primary" loading={installing} onClick={() => void install()}>
                            {translateStudio("studioCopy.scb4e8a773d0e")}
                        </Button>
                    </div>
                </div>
            }
        >
            <p className="mb-4 text-sm leading-6 text-foreground/55">
                {translateStudio("studioCopy.sa4e64d6ceea2")}
                <code>SKILL.md</code>
                {translateStudio("studioCopy.se200fe7c784e")}
            </p>
            <SegmentedControl
                className="skill-install-mode"
                block
                options={modeOptions}
                value={mode}
                onChange={(value) => {
                    setMode(value as InstallMode);
                    setFileList([]);
                }}
            />

            <Form form={form} layout="vertical" requiredMark="optional" className="skill-install-form">
                {mode === "github" ? (
                    <>
                        <Form.Item
                            name="url"
                            label={translateStudio("studioCopy.se6e5c550c29f")}
                            rules={[
                                { required: true, message: translateStudio("studioCopy.s5645d674c4c6") },
                                { type: "url", message: translateStudio("studioCopy.sd03dd5825506") },
                            ]}
                        >
                            <Input type="url" inputMode="url" spellCheck={false} prefix={<GitBranch className="size-4 text-foreground/35" />} placeholder="https://github.com/owner/repository" />
                        </Form.Item>
                        <div className="grid gap-x-3 sm:grid-cols-2">
                            <Form.Item name="ref" label={translateStudio("studioCopy.s228892fdc134")} extra={translateStudio("studioCopy.sd4d050c8c7b2")}>
                                <Input spellCheck={false} placeholder="main" />
                            </Form.Item>
                            <Form.Item name="subdir" label={translateStudio("studioCopy.s5e95052bbe52")} extra={translateStudio("studioCopy.s06618f2d7a7e")}>
                                <Input spellCheck={false} placeholder="skills/ai-director" />
                            </Form.Item>
                        </div>
                    </>
                ) : (
                    <>
                        <Upload.Dragger
                            accept={mode === "zip" ? ".zip,application/zip" : ".md,.markdown,text/markdown"}
                            maxCount={1}
                            fileList={fileList}
                            beforeUpload={(file) => {
                                if (file.size > 20 * 1024 * 1024) {
                                    message.error(translateStudio("studioCopy.s30ca882a293c"));
                                    return Upload.LIST_IGNORE;
                                }
                                return false;
                            }}
                            onChange={({ fileList: next }) => setFileList(next.slice(-1))}
                            onRemove={() => {
                                setFileList([]);
                                return true;
                            }}
                        >
                            <UploadCloud className="mx-auto mb-3 size-8 text-foreground/38" />
                            <div className="text-sm font-medium">
                                {translateStudio("studioCopy.s036f8f7f3499")}
                                {mode === "zip" ? translateStudio("studioCopy.sda6aac4d0fa9") : translateStudio("studioCopy.s3dcf3648be77")}
                            </div>
                            <div className="mt-1 text-xs text-foreground/45">{mode === "zip" ? translateStudio("studioCopy.s7cd2ac1017ba") : translateStudio("studioCopy.s399338682d75")}</div>
                        </Upload.Dragger>
                        <div className="mt-4 grid gap-x-3 sm:grid-cols-2">
                            <Form.Item name="name" label={translateStudio("studioCopy.sfed58d419636")} extra={translateStudio("studioCopy.s2c1f7a4b9672")}>
                                <Input maxLength={80} autoComplete="off" />
                            </Form.Item>
                            <Form.Item name="description" label={translateStudio("studioCopy.s2e1ad5ef196c")} extra={translateStudio("studioCopy.s2c1f7a4b9672")}>
                                <Input maxLength={500} autoComplete="off" />
                            </Form.Item>
                        </div>
                    </>
                )}

                <div className="grid gap-x-3 sm:grid-cols-2">
                    <Form.Item name="tag" label={translateStudio("studioCopy.s63443790ce09")} rules={[{ required: true, message: translateStudio("studioCopy.sdae2cf45c8b6") }]}>
                        <Select options={fallbackSkillCategories} />
                    </Form.Item>
                    <Form.Item name="is_public" label={translateStudio("studioCopy.s853a55f3eea0")} valuePropName="checked" extra={translateStudio("studioCopy.s3449ea58e50e")}>
                        <Switch checkedChildren={translateStudio("studioCopy.s7a73baf0ce9a")} unCheckedChildren={translateStudio("studioCopy.s94df451074d7")} />
                    </Form.Item>
                </div>
                {mode === "github" ? (
                    <Form.Item name="autoUpdate" label={translateStudio("studioCopy.s6e9adb42a289")} valuePropName="checked" extra={translateStudio("studioCopy.s936e20f8662e")}>
                        <Switch checkedChildren={translateStudio("studioCopy.s8da97ddda990")} unCheckedChildren={translateStudio("studioCopy.s3fd47edce45b")} />
                    </Form.Item>
                ) : null}
            </Form>
        </Modal>
    );
}
