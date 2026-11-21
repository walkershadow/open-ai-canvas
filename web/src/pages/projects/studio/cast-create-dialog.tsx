import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { App, Input, Select } from "antd";

import { AppModal } from "@/components/ui/product/app-modal";
import { createDramaCast, type DramaCast, type DramaCastKind } from "@/services/api/drama";
import { CAST_KIND_LABEL } from "../drama-shared";
import { CastImageFields, type CastImageFieldsValue } from "./cast-image-fields";

export function CastCreateDialog({ projectId, initialKind, onClose, onCreated }: { projectId: string; initialKind: DramaCastKind; onClose: () => void; onCreated: (cast: DramaCast) => void }) {
    const { message } = App.useApp();
    const [kind, setKind] = useState(initialKind);
    const [name, setName] = useState("");
    const [appearance, setAppearance] = useState("");
    const [imageFields, setImageFields] = useState<CastImageFieldsValue>({});
    const create = useMutation({
        mutationFn: () => createDramaCast(projectId, { kind, name: name.trim(), appearance: appearance.trim(), ...imageFields }),
        onSuccess: ({ cast }) => {
            message.success(translateStudio("studioCopy.s283da4c4ba0c"));
            onCreated(cast);
            onClose();
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s8d9ca13bac59")),
    });
    return (
        <AppModal
            open
            title={translateStudio("studioCopy.sfb65ffaaf0cb")}
            rootClassName="drama-root"
            width={600}
            onCancel={() => !create.isPending && onClose()}
            onOk={() => create.mutate()}
            okText={translateStudio("studioCopy.s8d6347cdac37")}
            cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
            confirmLoading={create.isPending}
            okButtonProps={{ disabled: !name.trim() || !appearance.trim() }}
            cancelButtonProps={{ disabled: create.isPending }}
            maskClosable={!create.isPending}
            closable={!create.isPending}
        >
            <div className="drama-cast-form">
                <label className="drama-field">
                    <span className="drama-field-label">{translateStudio("studioCopy.sabb13611a5fc")}</span>
                    <Select
                        aria-label={translateStudio("studioCopy.sabb13611a5fc")}
                        value={kind}
                        disabled={create.isPending}
                        onChange={setKind}
                        options={(["character", "scene", "prop"] as const).map((value) => ({ value, label: CAST_KIND_LABEL[value] }))}
                    />
                </label>
                <label className="drama-field">
                    <span className="drama-field-label">{translateStudio("studioCopy.sd44e9b3d3b31")}</span>
                    <Input aria-label={translateStudio("studioCopy.sab484ae7144f")} value={name} maxLength={60} disabled={create.isPending} onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="drama-field">
                    <span className="drama-field-label">{translateStudio("studioCopy.s3ca26b222dab")}</span>
                    <Input.TextArea
                        aria-label={translateStudio("studioCopy.s8d61f38ec06b")}
                        value={appearance}
                        maxLength={1000}
                        autoSize={{ minRows: 3, maxRows: 7 }}
                        disabled={create.isPending}
                        onChange={(event) => setAppearance(event.target.value)}
                        placeholder={translateStudio("studioCopy.s1a1735aceb0b")}
                    />
                </label>
                <CastImageFields projectId={projectId} appearance={appearance} value={imageFields} disabled={create.isPending} onChange={(patch) => setImageFields((current) => ({ ...current, ...patch }))} />
            </div>
        </AppModal>
    );
}
