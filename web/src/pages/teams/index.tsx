import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Input, Select, Tag } from "antd";
import { ArrowRight, Building2, Plus, UserPlus, Users } from "lucide-react";
import { Link, Outlet, useNavigate, useParams, useSearchParams } from "react-router";
import { WorkspacePage, PageHeader } from "@/components/layout/workspace-page";
import { openTeamInvitations } from "@/components/layout/team-invitation-center";
import { AppModal } from "@/components/ui/product/app-modal";
import { teamKeys } from "@/lib/team-query-keys";
import { createTeam, createTeamGroup, getTeam, listTeams } from "@/services/api/teams";
import { ApiError } from "@/services/api/request";
import { useUserStore } from "@/stores/use-user-store";

export function TeamQueryError({ error, retry }: { error: Error; retry: () => unknown }) {
    return <Alert type="error" showIcon title={translateStudio("studioCopy.s6aa27f14bff1")} description={error.message} action={<Button onClick={() => void retry()}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>} />;
}

export default function TeamsPage() {
    const userId = useUserStore((state) => state.user?.id) || "";
    const teams = useQuery({ queryKey: teamKeys.list(userId), queryFn: ({ signal }) => listTeams(signal) });
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { message } = App.useApp();
    const [params, setParams] = useSearchParams();
    const creating = params.has("create");
    const parentId = params.get("parent") || "";
    const roots = teams.data?.filter((team) => !team.parentId) || [];
    const owned = roots.filter((team) => team.role === "owner");
    const canCreateHere = !parentId || owned.some((team) => team.id === parentId);
    const [name, setName] = useState("");
    const openCreate = (parent?: string) => {
        setName("");
        setParams(parent ? { create: "1", parent } : { create: "1" });
    };
    const create = useMutation({
        mutationFn: () => (parentId ? createTeamGroup(parentId, name.trim()) : createTeam(name.trim())),
        onSuccess: async (team) => {
            await queryClient.invalidateQueries({ queryKey: teamKeys.all(userId) });
            navigate(`/teams/${encodeURIComponent(team.id)}`, { replace: true });
        },
        onError: (error) => message.error(error.message),
    });
    return (
        <WorkspacePage>
            <PageHeader
                title={translateStudio("studioCopy.s10aa79dff193")}
                description={translateStudio("studioCopy.s5c3347f9710d")}
                actions={
                    <>
                        <Button icon={<UserPlus className="size-4" />} onClick={openTeamInvitations}>
                            {translateStudio("studioCopy.s46292d8167d7")}
                        </Button>
                        <Button type="primary" icon={<Plus className="size-4" />} onClick={() => openCreate()}>
                            {translateStudio("studioCopy.s9afb05b80ec1")}
                        </Button>
                    </>
                }
            />
            <div className="mt-6">
                {teams.isError ? <TeamQueryError error={teams.error} retry={teams.refetch} /> : null}
                {teams.isPending ? <p role="status">{translateStudio("studioCopy.sf6e6a091216e")}</p> : null}
                {teams.data?.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-12 text-center">
                        <Users className="mx-auto mb-3 size-8 text-foreground/40" />
                        <h2 className="font-semibold">{translateStudio("studioCopy.s6e671848b616")}</h2>
                        <p className="mt-2 text-sm text-foreground/60">{translateStudio("studioCopy.s55e5e08d0f8e")}</p>
                    </div>
                ) : null}
                <div className="grid items-start gap-4 md:grid-cols-2">
                    {!teams.isError &&
                        roots.map((team) => (
                            <section key={team.id} className="rounded-xl border border-border bg-background p-4">
                                <Link to={`/teams/${encodeURIComponent(team.id)}`} className="flex items-center gap-3 rounded-lg p-2 hover:bg-surface-hover">
                                    <span className="space-directory-icon">
                                        <Building2 aria-hidden />
                                    </span>
                                    <h2 className="min-w-0 flex-1 truncate font-semibold">{team.name}</h2>
                                    <Tag>{team.role === "owner" ? translateStudio("studioCopy.s43a7f4b4c5c8") : translateStudio("studioCopy.s6e6d6ddbb7c1")}</Tag>
                                    <ArrowRight className="size-4" aria-hidden />
                                </Link>
                                <ul className="ml-4 border-l border-border pl-3">
                                    {teams.data
                                        ?.filter((group) => group.parentId === team.id)
                                        .map((group) => (
                                            <li key={group.id}>
                                                <Link className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-surface-hover" to={`/teams/${encodeURIComponent(group.id)}`}>
                                                    <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                                                    <span className="truncate">{group.name}</span>
                                                </Link>
                                            </li>
                                        ))}
                                </ul>
                                {team.role === "owner" ? (
                                    <Button type="text" size="small" className="mt-2" icon={<Plus className="size-3.5" />} onClick={() => openCreate(team.id)}>
                                        {translateStudio("studioCopy.s838435f9d37a")}
                                    </Button>
                                ) : null}
                            </section>
                        ))}
                </div>
            </div>
            <AppModal
                centered
                title={parentId ? translateStudio("studioCopy.s838435f9d37a") : translateStudio("studioCopy.s9afb05b80ec1")}
                open={creating}
                onCancel={() => {
                    if (!create.isPending) setParams({}, { replace: true });
                }}
                onOk={() => create.mutate()}
                confirmLoading={create.isPending}
                okText={translateStudio("studioCopy.scde2cd071d25")}
                okButtonProps={{ disabled: !name.trim() || !canCreateHere }}
            >
                <label className="mb-4 block space-y-2">
                    <span>{translateStudio("studioCopy.s76e2f76ee971")}</span>
                    <Select
                        aria-label={translateStudio("studioCopy.s76e2f76ee971")}
                        className="w-full"
                        value={parentId}
                        disabled={create.isPending}
                        onChange={(parent: string) => setParams(parent ? { create: "1", parent } : { create: "1" }, { replace: true })}
                        options={[{ value: "", label: translateStudio("studioCopy.s17bb67183222") }, ...owned.map((company) => ({ value: company.id, label: company.name }))]}
                    />
                </label>
                <label className="block space-y-2">
                    <span>{parentId ? translateStudio("studioCopy.sc4ff5dc6d3e1") : translateStudio("studioCopy.s9ed1d47c5908")}</span>
                    <Input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={80}
                        disabled={create.isPending}
                        placeholder={parentId ? translateStudio("studioCopy.s5141958623fb") : translateStudio("studioCopy.s903da7d845c2")}
                        onPressEnter={() => {
                            if (name.trim() && canCreateHere && !create.isPending) create.mutate();
                        }}
                    />
                </label>
                <p className="mt-3 text-sm text-foreground/60">{parentId ? translateStudio("studioCopy.s6e1fd3162153") : translateStudio("studioCopy.sd4dbce73cb9c")}</p>
            </AppModal>
        </WorkspacePage>
    );
}

export function TeamWorkspacePage() {
    const { teamId = "" } = useParams();
    const userId = useUserStore((state) => state.user?.id) || "";
    const queryClient = useQueryClient();
    const teamQuery = useQuery({
        queryKey: [...teamKeys.space(userId, teamId), "detail"],
        queryFn: ({ signal }) => getTeam(teamId, signal),
        staleTime: 10_000,
        refetchOnWindowFocus: true,
        refetchInterval: () => (document.visibilityState === "visible" ? 30_000 : false),
        retry: false,
    });
    useEffect(() => {
        if (!(teamQuery.error instanceof ApiError) || ![401, 403, 404].includes(teamQuery.error.status || 0)) return;
        void queryClient.cancelQueries({ queryKey: teamKeys.space(userId, teamId) });
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] === "teams" && query.queryKey[1] === userId && query.queryKey[3] === teamId && query.queryKey[4] !== "detail" });
        void queryClient.invalidateQueries({ queryKey: teamKeys.list(userId) });
        void queryClient.invalidateQueries({ queryKey: teamKeys.credits(userId) });
    }, [queryClient, teamId, teamQuery.error, userId]);
    if (teamQuery.isError)
        return (
            <WorkspacePage>
                <PageHeader title={translateStudio("studioCopy.s38e08c06d5a9")} />
                <div className="mt-5">
                    <TeamQueryError error={teamQuery.error} retry={teamQuery.refetch} />
                </div>
                <Link className="mt-4 inline-block" to="/teams">
                    {translateStudio("studioCopy.s7fb0da1d012f")}
                </Link>
            </WorkspacePage>
        );
    if (!teamQuery.data)
        return (
            <WorkspacePage>
                <p role="status">{translateStudio("studioCopy.s29f2c39187d1")}</p>
            </WorkspacePage>
        );
    return <Outlet key={`${userId}:${teamId}`} context={teamQuery.data} />;
}
