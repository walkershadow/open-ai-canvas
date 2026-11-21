import { translate as translateStudio } from "@/i18n";
import { useRef, useState } from "react";
import { App, Button, Input, Switch } from "antd";
import { RefreshCw } from "lucide-react";

import { DEFAULT_DRAMA_STYLE_ID, findDramaStyle } from "@/lib/drama/drama-styles";
import { rebuildDramaCastImagePrompt, type DramaCastImageStyle } from "@/services/api/drama";
import { StyleCompositionPicker } from "../style-picker";

export type CastImageFieldsValue = DramaCastImageStyle & { imagePrompt?: string };

export function CastImageFields({
    projectId,
    castId,
    appearance,
    value,
    onChange,
    disabled = false,
}: {
    projectId: string;
    castId?: string;
    appearance: string;
    value: CastImageFieldsValue;
    onChange: (patch: CastImageFieldsValue) => void;
    disabled?: boolean;
}) {
    const { message } = App.useApp();
    const [building, setBuilding] = useState(false);
    const snapshot = JSON.stringify({ projectId, castId, appearance, ...value });
    const latest = useRef(snapshot);
    latest.current = snapshot;
    const ownStyle = Boolean(value.imageStyleId || value.imageStyleName || value.imageStylePrompt);
    const chooseStyle = (id: string) => {
        const style = findDramaStyle(id);
        if (style) onChange({ imageStyleId: style.id, imageStyleName: style.name, imageStylePrompt: style.prompt });
    };
    const rebuild = async () => {
        if (!castId) return;
        setBuilding(true);
        try {
            const result = await rebuildDramaCastImagePrompt(projectId, castId, { appearance, imageStyleId: value.imageStyleId || "", imageStyleName: value.imageStyleName || "", imageStylePrompt: value.imageStylePrompt || "" });
            if (latest.current === snapshot) {
                onChange({ imagePrompt: result.imagePrompt });
                message.success(translateStudio("studioCopy.s9ea8042b1730"));
            } else message.info(translateStudio("studioCopy.s6e10fe738b08"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sbb75e5aec632"));
        } finally {
            setBuilding(false);
        }
    };
    return (
        <div className="drama-cast-image-fields">
            <label className="drama-switch-label">
                <Switch
                    size="small"
                    checked={ownStyle}
                    disabled={disabled || building}
                    onChange={(checked) => (checked ? chooseStyle(value.imageStyleId || DEFAULT_DRAMA_STYLE_ID) : onChange({ imageStyleId: "", imageStyleName: "", imageStylePrompt: "" }))}
                />
                {translateStudio("studioCopy.s6fe2939294e6")}
            </label>
            {ownStyle ? <StyleCompositionPicker value={value.imageStyleId || DEFAULT_DRAMA_STYLE_ID} onChange={chooseStyle} disabled={disabled || building} /> : <small className="drama-editor-note">{translateStudio("studioCopy.s9d65a3fa8fe9")}</small>}
            <div className="drama-field-label">
                <span>{translateStudio("studioCopy.s483bf5ce3126")}</span>
                {castId ? (
                    <Button size="small" type="text" icon={<RefreshCw className="size-3.5" />} loading={building} disabled={disabled || !appearance.trim()} onClick={() => void rebuild()}>
                        {translateStudio("studioCopy.s5c77d7a91afc")}
                    </Button>
                ) : null}
            </div>
            <Input.TextArea
                aria-label={translateStudio("studioCopy.s483bf5ce3126")}
                value={value.imagePrompt || ""}
                maxLength={12000}
                autoSize={{ minRows: 3, maxRows: 8 }}
                disabled={disabled || building}
                placeholder={translateStudio("studioCopy.s0661177e2968")}
                onChange={(event) => onChange({ imagePrompt: event.target.value })}
            />
            <small className="drama-editor-note">{translateStudio("studioCopy.s856e2a5d758f")}</small>
        </div>
    );
}
