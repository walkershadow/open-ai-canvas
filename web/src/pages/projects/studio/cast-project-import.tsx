import { translate as translateStudio } from "@/i18n";
import { useDeferredValue, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { App, Button, Checkbox, Select } from "antd";
import { Link2 } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { importDramaCast, listDramas, type DramaCast } from "@/services/api/drama";
import { useDramaCast, useDramaSummary } from "./use-studio";
import { CAST_KIND_LABEL, MediaThumb } from "../drama-shared";

// 与服务端 production.NormalizeName 对齐，预览不能把空格或标点差异误报为新增。
const normalizeCastName = (value: string) => value.toLowerCase().replace(/[\p{White_Space}\p{P}]/gu, "");

export function CastProjectImport({ projectId, currentCast, onClose, onImported }: { projectId: string; currentCast: DramaCast[]; onClose: () => void; onImported: () => void }) {
    const { message } = App.useApp();
    const [search, setSearch] = useState("");
    const query = useDeferredValue(search.trim());
    const [sourceProjectId, setSourceProjectId] = useState("");
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [matchByName, setMatchByName] = useState(true);
    const [replaceExisting, setReplaceExisting] = useState(false);
    const projects = useQuery({ queryKey: ["dramas", "cast-import", query], queryFn: ({ signal }) => listDramas({ page: 1, pageSize: 100, q: query || undefined }, signal) });
    const sourceSummary = useDramaSummary(sourceProjectId);
    const source = useDramaCast(sourceProjectId, sourceSummary.data);
    const bases = useMemo(() => source.data?.cast.filter((item) => !item.parentId) || [], [source.data]);
    const picked = bases.filter((item) => selected.has(item.id));
    const importAssets = useMutation({
        mutationFn: () => importDramaCast(projectId, { sourceProjectId, castIds: picked.map((item) => item.id), matchByName, replaceExisting }),
        onSuccess: (result) => {
            onImported();
            if (result.imported) {
                message.success(translateStudio("studioCopy.s0543d2c54975", { p0: result.imported, p1: result.skipped ? translateStudio("studioCopy.sba7a5fcf79c3", { p0: result.skipped }) : "" }));
                onClose();
            } else message.info(translateStudio("studioCopy.s34ff1e8fc590"));
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sad8bb22e2850")),
    });
    const changeSource = (id: string) => {
        setSourceProjectId(id);
        setSelected(new Set());
        setReplaceExisting(false);
    };
    const toggle = (id: string, checked: boolean) =>
        setSelected((previous) => {
            const next = new Set(previous);
            if (checked) next.add(id);
            else next.delete(id);
            return next;
        });
    const description = (item: DramaCast) => {
        if (currentCast.some((target) => target.sourceProjectId === sourceProjectId && target.sourceCastId === item.id)) return replaceExisting ? translateStudio("studioCopy.seda345245513") : translateStudio("studioCopy.s0b715f77509d");
        const matches = matchByName ? currentCast.filter((target) => !target.parentId && target.kind === item.kind && normalizeCastName(target.name) === normalizeCastName(item.name)) : [];
        if (matches.length > 1) return translateStudio("studioCopy.s91520f52901a");
        if (!matches.length) return translateStudio("studioCopy.s6d68f96fae66");
        if (matches[0].imageResourceId && !replaceExisting) return translateStudio("studioCopy.s09beda01c756");
        return replaceExisting && matches[0].imageResourceId ? translateStudio("studioCopy.s72baa7d1a22a") : translateStudio("studioCopy.s9cf889a71a69");
    };
    return (
        <AppModal
            open
            title={translateStudio("studioCopy.s2632b5ca0525")}
            rootClassName="drama-root"
            width={720}
            onCancel={() => !importAssets.isPending && onClose()}
            onOk={() => importAssets.mutate()}
            okText={translateStudio("studioCopy.s92d64c948832", { p0: picked.length })}
            cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
            confirmLoading={importAssets.isPending}
            okButtonProps={{ disabled: !picked.length || source.isFetching || source.isError }}
            cancelButtonProps={{ disabled: importAssets.isPending }}
            maskClosable={!importAssets.isPending}
            closable={!importAssets.isPending}
        >
            <div className="drama-cast-form">
                <p className="drama-editor-note">{translateStudio("studioCopy.s91c301624e7a")}</p>
                <Select
                    aria-label={translateStudio("studioCopy.s0307f6c68f0e")}
                    placeholder={translateStudio("studioCopy.sd7eba8055c12")}
                    showSearch
                    filterOption={false}
                    onSearch={setSearch}
                    value={sourceProjectId || undefined}
                    onChange={changeSource}
                    loading={projects.isFetching}
                    disabled={importAssets.isPending}
                    options={projects.data?.items.filter((item) => item.project.id !== projectId).map((item) => ({ value: item.project.id, label: item.project.name }))}
                />
                {projects.isError ? (
                    <p role="alert">
                        {translateStudio("studioCopy.se3a01944a59d")}
                        <Button size="small" onClick={() => void projects.refetch()}>
                            {translateStudio("studioCopy.sb8784c8dd563")}
                        </Button>
                    </p>
                ) : null}
                {projects.data?.hasMore ? <small className="drama-editor-note">{translateStudio("studioCopy.sbf04260ece1c")}</small> : null}
                {sourceProjectId ? (
                    <>
                        {source.isPending ? (
                            <p role="status">{translateStudio("studioCopy.sadca585742d4")}</p>
                        ) : source.isError ? (
                            <p role="alert">
                                {translateStudio("studioCopy.se288784940cf")}
                                <Button size="small" onClick={() => void source.refetch()}>
                                    {translateStudio("studioCopy.sb8784c8dd563")}
                                </Button>
                            </p>
                        ) : (
                            <>
                                <div className="drama-editor-row">
                                    <span>
                                        {bases.length}
                                        {translateStudio("studioCopy.s410a9ab7a0d1")}
                                    </span>
                                    <Button size="small" disabled={importAssets.isPending || !bases.length} onClick={() => setSelected(picked.length === bases.length ? new Set() : new Set(bases.map((item) => item.id)))}>
                                        {picked.length === bases.length && bases.length ? translateStudio("studioCopy.sf4d4bae588c4") : translateStudio("studioCopy.s3a5040b68abf")}
                                    </Button>
                                </div>
                                <div className="drama-cast-import-list thin-scrollbar" role="group" aria-label={translateStudio("studioCopy.s00f83b463e10")}>
                                    {bases.map((item) => {
                                        const lookCount = source.data?.cast.filter((look) => look.parentId === item.id).length || 0;
                                        return (
                                            <div key={item.id} className="drama-cast-import-item">
                                                <Checkbox
                                                    aria-label={translateStudio("studioCopy.scb74c0806b37", { p0: item.name })}
                                                    checked={selected.has(item.id)}
                                                    disabled={importAssets.isPending}
                                                    onChange={(event) => toggle(item.id, event.target.checked)}
                                                />
                                                <span className="drama-cast-import-thumb">{item.imageResourceId ? <MediaThumb resourceId={item.imageResourceId} alt={item.name} /> : <Link2 className="size-5 opacity-40" />}</span>
                                                <span className="drama-cast-import-description">
                                                    <strong>
                                                        {item.name}{" "}
                                                        <small>
                                                            {CAST_KIND_LABEL[item.kind]}
                                                            {lookCount ? translateStudio("studioCopy.sa4d5ccebb13b", { p0: lookCount }) : ""}
                                                        </small>
                                                    </strong>
                                                    <small>{description(item)}</small>
                                                </span>
                                            </div>
                                        );
                                    })}
                                    {!bases.length ? <p className="drama-editor-note">{translateStudio("studioCopy.sab7acab91359")}</p> : null}
                                </div>
                            </>
                        )}
                    </>
                ) : null}
                <Checkbox
                    checked={matchByName}
                    disabled={importAssets.isPending}
                    onChange={(event) => {
                        setMatchByName(event.target.checked);
                        setReplaceExisting(false);
                    }}
                >
                    {translateStudio("studioCopy.sacda02e7dc4b")}
                </Checkbox>
                <Checkbox checked={replaceExisting} disabled={!matchByName || importAssets.isPending} onChange={(event) => setReplaceExisting(event.target.checked)}>
                    {translateStudio("studioCopy.s04471744aa4a")}
                </Checkbox>
                <p className="drama-editor-note">{translateStudio("studioCopy.sa32238cfcc67")}</p>
            </div>
        </AppModal>
    );
}
