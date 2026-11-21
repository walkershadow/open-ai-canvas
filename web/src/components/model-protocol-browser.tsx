import { translate as translateStudio } from "@/i18n";
import { ChoiceBrowser } from "./choice-browser";
import type { ModelProtocolDefinition, ProtocolCapability } from "@/lib/model-protocols";

export function ModelProtocolBrowser({
    capability,
    protocols,
    ...props
}: {
    capability?: ProtocolCapability;
    protocols: ModelProtocolDefinition[];
    value?: string;
    onChange?: (value: string) => void;
    loading?: boolean;
    error?: string;
    disabled?: boolean;
    id?: string;
}) {
    const options = protocols
        .filter((protocol) => (!capability || protocol.capability === capability) && protocol.enabled !== false)
        .map((protocol) => ({
            value: protocol.value,
            label: protocol.label,
            subtitle: protocol.create,
            vendor: protocol.vendor,
            searchText: [protocol.value, protocol.version].filter(Boolean).join(" "),
            details: [
                ...(protocol.version ? [{ label: translateStudio("studioCopy.s1333558e371d"), value: protocol.version }] : []),
                { label: translateStudio("studioCopy.s393e1241552b"), value: <code>{protocol.create}</code> },
                { label: translateStudio("studioCopy.sc3760858cdb6"), value: protocol.contentType },
                { label: translateStudio("studioCopy.s3b1f210d39e3"), value: protocol.poll ? translateStudio("studioCopy.s5c073e7c7383") : translateStudio("studioCopy.sa3b4c380c1c5") },
                { label: translateStudio("studioCopy.sa488e93d69cc"), value: protocol.media },
                ...(protocol.imageParameters ? [{ label: translateStudio("studioCopy.s349f3def657d"), value: protocol.imageParameters.map((p) => p.label).join("、") }] : []),
            ],
        }));

    return <ChoiceBrowser key={capability || "all"} {...props} label={translateStudio("studioCopy.sae45b0565bd7")} placeholder={translateStudio("studioCopy.s4879142a3ef2")} options={options} />;
}
