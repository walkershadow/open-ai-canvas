import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { Modal } from "antd";
import { AudioLines, Box, FileText, Image as ImageIcon, UserRound, Video } from "lucide-react";
import { CachedResourceImage } from "@/components/cached-resource-image";
import { AssetDrawer } from "@/pages/assets/asset-library-panels";
import { resolveMediaUrl } from "@/services/file-storage";
import type { Asset, AssetKind } from "@/stores/use-asset-store";

export function personalAssetIcon(kind: AssetKind) {
    return { audio: AudioLines, video: Video, image: ImageIcon, text: FileText, model: Box, entity: UserRound }[kind];
}

function PlayablePreview({ asset }: { asset: Extract<Asset, { kind: "audio" | "video" }> }) {
    const [url, setUrl] = useState("");
    const [error, setError] = useState(false);
    useEffect(() => {
        let active = true;
        setUrl("");
        setError(false);
        resolveMediaUrl(asset.data.storageKey, asset.data.url)
            .then((value) => {
                if (active) {
                    setUrl(value);
                    if (!value) setError(true);
                }
            })
            .catch(() => {
                if (active) setError(true);
            });
        return () => {
            active = false;
        };
    }, [asset.id, asset.data.storageKey, asset.data.url]);
    if (error) return <p role="alert">{translateStudio("studioCopy.sb9b37f5c0359")}</p>;
    if (!url) return <p role="status">{translateStudio("studioCopy.s5ebe023d766b")}</p>;
    return asset.kind === "audio" ? (
        <audio aria-label={asset.title} controls preload="metadata" src={url} onError={() => setError(true)} className="w-full" />
    ) : (
        <video aria-label={asset.title} controls playsInline preload="metadata" src={url} onError={() => setError(true)} className="max-h-[65vh] max-w-full" />
    );
}

export function CanvasWorkspacePersonalAssetPreview({ asset, onClose }: { asset: Asset | null; onClose: () => void }) {
    if (asset?.kind === "entity") return <AssetDrawer asset={asset} onClose={onClose} onCopy={() => {}} onDownload={() => {}} />;
    return (
        <Modal open={Boolean(asset)} title={asset?.title || translateStudio("studioCopy.s41f5a2620e4b")} footer={null} onCancel={onClose} destroyOnHidden>
            {asset?.kind === "image" ? (
                <div className="flex min-h-32 justify-center">
                    <CachedResourceImage
                        src={asset.data.dataUrl || asset.coverUrl}
                        storageKey={asset.data.storageKey}
                        alt={asset.title}
                        eager
                        className="max-h-[65vh] max-w-full object-contain"
                        fallback={<p role="alert">{translateStudio("studioCopy.sd292a95f61fa")}</p>}
                    />
                </div>
            ) : null}
            {asset?.kind === "video" || asset?.kind === "audio" ? <PlayablePreview key={asset.id} asset={asset} /> : null}
            {asset?.kind === "text" ? <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words">{asset.data.content || translateStudio("studioCopy.s7d77a938e62b")}</pre> : null}
            {asset?.kind === "model" ? <p>{translateStudio("studioCopy.s8edb25ed75ad")}</p> : null}
        </Modal>
    );
}
