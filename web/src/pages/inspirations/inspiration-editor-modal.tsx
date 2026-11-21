import { translate as translateStudio } from "@/i18n";
import { Button, Form, Input, Select } from "antd";

import { AppModal } from "@/components/ui/product/app-modal";
import type { CreationInspiration } from "@/lib/inspirations/catalog";
import { normalizeDraft, type InspirationDraft } from "@/stores/use-inspiration-store";

export type InspirationCategoryChoice = { label: string; value: string };

/** 编辑器只收集用户能填的字段；id、来源、署名由本地库自己管。 */
type FormValues = {
    title: string;
    description?: string;
    image: string;
    mode: CreationInspiration["mode"];
    category?: string;
    tags?: string;
    ratio?: string;
    prompt: string;
    promptZh?: string;
};

function toFormValues(item: CreationInspiration | null): FormValues {
    return {
        title: item?.title ?? "",
        description: item?.description ?? "",
        image: item?.image ?? "",
        mode: item?.mode ?? "image",
        category: item?.category ?? "",
        tags: item?.tags?.join("，") ?? "",
        ratio: item?.ratio ?? "",
        prompt: item?.prompt ?? "",
        promptZh: item?.promptZh ?? "",
    };
}

export function InspirationEditorModal({
    open,
    item,
    categoryOptions,
    onClose,
    onSubmit,
}: {
    open: boolean;
    item: CreationInspiration | null;
    categoryOptions: InspirationCategoryChoice[];
    onClose: () => void;
    onSubmit: (draft: InspirationDraft) => void;
}) {
    const [form] = Form.useForm<FormValues>();

    const handleOk = async () => {
        const values = await form.validateFields().catch(() => null);
        if (!values) return;
        const tags = (values.tags ?? "")
            .split(/[，,]/)
            .map((tag) => tag.trim())
            .filter(Boolean);
        // 走 store 里同一套收敛规则，表单不做第二套校验。
        const draft = normalizeDraft({
            title: values.title,
            description: values.description ?? "",
            image: values.image,
            mode: values.mode,
            prompt: values.prompt,
            promptZh: values.promptZh,
            category: values.category,
            ratio: values.ratio,
            ...(tags.length ? { tags } : {}),
        });
        onSubmit(draft);
        form.resetFields();
        onClose();
    };

    return (
        <AppModal
            open={open}
            title={item ? translateStudio("studioCopy.s9e7d5a4fface") : translateStudio("studioCopy.se2acafcfee74")}
            width={720}
            onCancel={() => {
                form.resetFields();
                onClose();
            }}
            afterOpenChange={(visible) => {
                if (visible) form.setFieldsValue(toFormValues(item));
            }}
            footer={
                <div className="flex justify-end gap-2">
                    <Button
                        onClick={() => {
                            form.resetFields();
                            onClose();
                        }}
                    >
                        {translateStudio("studioCopy.s2cd0f3be8738")}
                    </Button>
                    <Button type="primary" onClick={() => void handleOk()}>
                        {item ? translateStudio("common.save") : translateStudio("canvasA.characterLibrary.create")}
                    </Button>
                </div>
            }
        >
            <Form form={form} layout="vertical" initialValues={toFormValues(item)} preserve={false}>
                {/* 字段较多，不限高的话底部按钮会被顶出视口，提交就点不到了。 */}
                <div className="max-h-[64vh] overflow-y-auto pr-1">
                    <Form.Item name="title" label={translateStudio("library.assets.form.title")} rules={[{ required: true, message: translateStudio("studioCopy.s2f2c78314cc0") }]}>
                        <Input placeholder={translateStudio("studioCopy.sa4a2d52eb4f2")} maxLength={80} />
                    </Form.Item>
                    <Form.Item name="description" label={translateStudio("studioCopy.s1132b4812468")}>
                        <Input placeholder={translateStudio("studioCopy.s26675307d956")} maxLength={120} />
                    </Form.Item>
                    <Form.Item name="image" label={translateStudio("studioCopy.sca6844ca55f8")} rules={[{ required: true, message: translateStudio("studioCopy.se33fe06ae5c1") }]}>
                        <Input placeholder={translateStudio("studioCopy.s1d4c1392e446")} />
                    </Form.Item>
                    <div className="grid gap-x-4 sm:grid-cols-3">
                        <Form.Item name="mode" label={translateStudio("studioCopy.sd59befeb4f02")} rules={[{ required: true }]}>
                            <Select
                                options={[
                                    { label: translateStudio("studioCopy.sd24c10d37db0"), value: "image" },
                                    { label: translateStudio("studioCopy.sc20f7618d330"), value: "video" },
                                    { label: translateStudio("studioCopy.sdd81861811e5"), value: "text" },
                                ]}
                            />
                        </Form.Item>
                        <Form.Item name="category" label={translateStudio("studioCopy.s515559957fd3")}>
                            <Select allowClear showSearch placeholder={translateStudio("studioCopy.s40f91a084288")} options={categoryOptions} />
                        </Form.Item>
                        <Form.Item name="ratio" label={translateStudio("studioCopy.s5c6d39030a4a")}>
                            <Input placeholder={translateStudio("studioCopy.s45aded70fe60")} maxLength={12} />
                        </Form.Item>
                    </div>
                    <Form.Item name="tags" label={translateStudio("studioCopy.s1d0fd5f9336d")} extra={translateStudio("studioCopy.sf28170fb769a")}>
                        <Input placeholder={translateStudio("studioCopy.s97f111fb4686")} maxLength={120} />
                    </Form.Item>
                    <Form.Item name="prompt" label={translateStudio("studioCopy.s8143f564e4ac")} rules={[{ required: true, message: translateStudio("studioCopy.s721b347a5be7") }]}>
                        <Input.TextArea rows={6} placeholder={translateStudio("studioCopy.s5bc80eabeab7")} />
                    </Form.Item>
                    <Form.Item name="promptZh" label={translateStudio("studioCopy.s838617f115d2")} extra={translateStudio("studioCopy.s2f9b83808fef")}>
                        <Input.TextArea rows={4} placeholder={translateStudio("studioCopy.s04a61181f453")} />
                    </Form.Item>
                </div>
            </Form>
        </AppModal>
    );
}
