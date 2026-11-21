import { translate as translateStudio } from "@/i18n";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Select } from "antd";
import { Link } from "react-router";
import { AppModal } from "@/components/ui/product/app-modal";
import { teamKeys } from "@/lib/team-query-keys";
import { listTeams, type TeamAssetPublicationResult } from "@/services/api/teams";
import { createPersonalAssetPublication } from "@/services/team-asset-publication";
import { useUserStore } from "@/stores/use-user-store";

export function TeamAssetShareModal({ assetIds, onClose }: { assetIds: readonly string[]; onClose: () => void }) {
    const userId = useUserStore((state) => state.user?.id) || "";
    const queryClient = useQueryClient();
    const [teamId, setTeamId] = useState<string>();
    const [remainingIds, setRemainingIds] = useState(() => [...assetIds]);
    const operation = useRef<ReturnType<typeof createPersonalAssetPublication> | undefined>(undefined);
    const [results, setResults] = useState<TeamAssetPublicationResult[]>([]);
    const teams = useQuery({ queryKey: teamKeys.list(userId), queryFn: ({ signal }) => listTeams(signal) });
    const publish = useMutation({
        mutationFn: async () => {
            if (!teamId) throw new Error(translateStudio("studioCopy.s08e55f2b581e"));
            operation.current ??= createPersonalAssetPublication(teamId, remainingIds, crypto.randomUUID());
            return operation.current();
        },
        onSuccess: async (next) => {
            setResults((current) => [...current.filter((result) => !next.some((item) => item.sourceAssetId === result.sourceAssetId)), ...next]);
            setRemainingIds(next.filter((result) => result.error).map((result) => result.sourceAssetId));
            operation.current = undefined;
            await queryClient.invalidateQueries({ queryKey: teamKeys.space(userId, teamId!) });
        },
    });
    const succeeded = results.filter((result) => result.asset).length;
    return (
        <AppModal
            centered
            title={translateStudio("studioCopy.sfeab3c714639")}
            open
            onCancel={() => {
                if (!publish.isPending) onClose();
            }}
            width={620}
            confirmLoading={publish.isPending}
            okText={publish.isError ? translateStudio("studioCopy.sef1575cbaa26") : translateStudio("studioCopy.s6bcf9823f32b", { p0: remainingIds.length })}
            okButtonProps={{ disabled: !teamId || !remainingIds.length }}
            onOk={() => publish.mutate()}
            cancelText={remainingIds.length ? translateStudio("studioCopy.s3fd47edce45b") : translateStudio("studioCopy.sc0b3fbff51cc")}
        >
            <div className="space-y-4">
                <Alert type="info" title={translateStudio("studioCopy.sb560a0357c8d", { p0: assetIds.length })} description={translateStudio("studioCopy.saad16f305053")} />
                <label className="block space-y-2">
                    <span>{translateStudio("studioCopy.saa3f7a889906")}</span>
                    <Select
                        className="w-full"
                        placeholder={translateStudio("studioCopy.s6013f3824a50")}
                        loading={teams.isPending}
                        value={teamId}
                        disabled={publish.isPending || results.length > 0 || publish.isError}
                        showSearch={{ optionFilterProp: "label" }}
                        options={teams.data?.map((team) => ({ value: team.id, label: team.parentName ? `${team.parentName} / ${team.name}` : team.name }))}
                        onChange={(value) => {
                            setTeamId(value);
                            operation.current = undefined;
                        }}
                    />
                </label>
                {teams.isError ? <Alert type="error" title={teams.error.message} action={<Button onClick={() => void teams.refetch()}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>} /> : null}
                {teams.data?.length === 0 ? (
                    <p>
                        {translateStudio("studioCopy.se98d96398b73")}
                        <Link to="/teams">{translateStudio("studioCopy.s6c3b1ba3fd3a")}</Link>
                        {translateStudio("studioCopy.s0b358a86a88b")}
                    </p>
                ) : null}
                {publish.isError ? <Alert type="error" title={translateStudio("studioCopy.sb3618558df37")} description={translateStudio("studioCopy.se5d356b0ef70", { p0: publish.error.message })} /> : null}
                {publish.isPending ? (
                    <p role="status" className="text-sm">
                        {translateStudio("studioCopy.s86c33b24f898")}
                    </p>
                ) : null}
                {succeeded ? <Alert type="success" title={translateStudio("studioCopy.s6393a1006ec1", { p0: succeeded })} action={<Link to={`/teams/${encodeURIComponent(teamId!)}/assets`}>{translateStudio("studioCopy.sdfa2095d8002")}</Link>} /> : null}
                <div className="max-h-72 space-y-2 overflow-auto">
                    {results
                        .filter((result) => result.error)
                        .map((result) => (
                            <Alert key={result.sourceAssetId} type="error" title={translateStudio("studioCopy.sa2fc21e457f7", { p0: result.sourceAssetId })} description={result.error?.msg} />
                        ))}
                </div>
            </div>
        </AppModal>
    );
}
