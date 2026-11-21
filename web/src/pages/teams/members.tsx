import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Input, Popconfirm, Table, Tag } from "antd";
import { UserPlus } from "lucide-react";
import { useNavigate, useOutletContext } from "react-router";
import { PageHeader } from "@/components/layout/workspace-page";
import { AppModal } from "@/components/ui/product/app-modal";
import { teamKeys } from "@/lib/team-query-keys";
import { inviteTeamUser, leaveTeam, listTeamInvitations, listTeamMembers, removeTeamMember, revokeTeamInvitation, searchTeamInviteCandidates, type TeamSummary } from "@/services/api/teams";
import { useUserStore } from "@/stores/use-user-store";

const invitationLabels = {
    pending: translateStudio("studioCopy.s82cfac4ce655"),
    accepted: translateStudio("studioCopy.sf0c489dc2296"),
    rejected: translateStudio("studioCopy.sf098218a3032"),
    revoked: translateStudio("studioCopy.s0462a8aa7036"),
    expired: translateStudio("studioCopy.s2fe0e3339ac4"),
};

export function TeamMembersPane() {
    const team = useOutletContext<TeamSummary>();
    const userId = useUserStore((state) => state.user?.id) || "";
    const owner = team.role === "owner";
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { message } = App.useApp();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    useEffect(() => {
        const timer = setTimeout(() => setQuery(search.trim()), 250);
        return () => clearTimeout(timer);
    }, [search]);
    const prefix = teamKeys.space(userId, team.id);
    const members = useQuery({ queryKey: [...prefix, "members"], queryFn: ({ signal }) => listTeamMembers(team.id, signal) });
    const invitations = useQuery({ queryKey: [...prefix, "invitations"], queryFn: ({ signal }) => listTeamInvitations(team.id, signal), enabled: owner });
    const candidates = useQuery({ queryKey: [...prefix, "candidates", query], queryFn: ({ signal }) => searchTeamInviteCandidates(team.id, query, signal), enabled: owner && open && Boolean(query) });
    const action = useMutation({
        mutationFn: async (input: { kind: "invite" | "revoke" | "remove" | "leave"; id?: string }) => {
            if (input.kind === "invite") return inviteTeamUser(team.id, input.id!);
            if (input.kind === "revoke") return revokeTeamInvitation(team.id, input.id!);
            if (input.kind === "remove") return removeTeamMember(team.id, input.id!);
            return leaveTeam(team.id);
        },
        onSuccess: async (_, input) => {
            if (input.kind === "leave") {
                queryClient.removeQueries({ queryKey: prefix });
                navigate("/teams");
            }
            await queryClient.invalidateQueries({ queryKey: teamKeys.all(userId) });
            message.success(input.kind === "invite" ? translateStudio("studioCopy.sa28e27c440ef") : translateStudio("studioCopy.s38de25e52295"));
        },
        onError: (error) => message.error(error.message),
    });
    return (
        <div className="space-y-5">
            <PageHeader
                title={translateStudio("studioCopy.sb9cac159b8d3")}
                description={translateStudio("studioCopy.s24db5ee06eaa")}
                actions={
                    owner ? (
                        <Button type="primary" icon={<UserPlus className="size-4" />} onClick={() => setOpen(true)}>
                            {translateStudio("studioCopy.saddfc25ab35b")}
                        </Button>
                    ) : (
                        <Popconfirm
                            title={translateStudio("studioCopy.s400b19fb9f2f")}
                            description={team.parentId ? translateStudio("studioCopy.sa85b4819b95c") : translateStudio("studioCopy.sbecc696ca13d")}
                            onConfirm={() => action.mutateAsync({ kind: "leave" })}
                        >
                            <Button danger loading={action.isPending}>
                                {translateStudio("studioCopy.sc86c82e35636")}
                            </Button>
                        </Popconfirm>
                    )
                }
            />
            {members.isError ? (
                <Alert type="error" title={translateStudio("studioCopy.sb0c13f1967ee")} description={members.error.message} action={<Button onClick={() => void members.refetch()}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>} />
            ) : null}
            <Table
                rowKey="id"
                loading={members.isPending}
                dataSource={members.data}
                pagination={false}
                scroll={{ x: 550 }}
                columns={[
                    {
                        title: translateStudio("studioCopy.s6e6d6ddbb7c1"),
                        key: "name",
                        render: (_, member) => (
                            <div>
                                <strong>{member.displayName || member.username}</strong>
                                <div className="text-xs text-foreground/60">@{member.username}</div>
                            </div>
                        ),
                    },
                    { title: translateStudio("studioCopy.sc47b54e84e79"), dataIndex: "role", render: (role) => <Tag>{role === "owner" ? translateStudio("studioCopy.s43a7f4b4c5c8") : translateStudio("studioCopy.s6e6d6ddbb7c1")}</Tag> },
                    {
                        title: translateStudio("studioCopy.sed31fbb483ee"),
                        key: "actions",
                        render: (_, member) =>
                            owner && member.role !== "owner" ? (
                                <Popconfirm
                                    title={translateStudio("studioCopy.sa81154786e80", { p0: member.displayName || member.username })}
                                    description={team.parentId ? translateStudio("studioCopy.s04292cc83593") : translateStudio("studioCopy.sa868a0dd04b7")}
                                    onConfirm={() => action.mutateAsync({ kind: "remove", id: member.id })}
                                >
                                    <Button danger size="small" disabled={action.isPending}>
                                        {translateStudio("studioCopy.s6135d4159e89")}
                                    </Button>
                                </Popconfirm>
                            ) : (
                                <span className="text-foreground/40">—</span>
                            ),
                    },
                ]}
            />
            {owner ? (
                <section className="space-y-3">
                    <h2 className="font-semibold">{translateStudio("studioCopy.sc9afd4266324")}</h2>
                    {invitations.isError ? <Alert type="error" title={invitations.error.message} /> : null}
                    <Table
                        rowKey="id"
                        loading={invitations.isPending}
                        dataSource={invitations.data}
                        pagination={{ pageSize: 10 }}
                        scroll={{ x: 550 }}
                        columns={[
                            { title: translateStudio("studioCopy.s07bef56e0e3c"), dataIndex: "inviteeName" },
                            { title: translateStudio("studioCopy.s6320b4a8722a"), dataIndex: "status", render: (status: keyof typeof invitationLabels) => <Tag>{invitationLabels[status]}</Tag> },
                            { title: translateStudio("studioCopy.s9c2a28e8f98f"), dataIndex: "expiresAt", render: (value: string) => new Date(value).toLocaleString() },
                            {
                                title: translateStudio("studioCopy.sed31fbb483ee"),
                                key: "actions",
                                render: (_, invitation) =>
                                    invitation.status === "pending" ? (
                                        <Button size="small" disabled={action.isPending} onClick={() => action.mutate({ kind: "revoke", id: invitation.id })}>
                                            {translateStudio("studioCopy.s6b5819895525")}
                                        </Button>
                                    ) : null,
                            },
                        ]}
                    />
                </section>
            ) : null}
            <AppModal centered title={team.parentId ? translateStudio("studioCopy.s328a2b240cb5") : translateStudio("studioCopy.sa1a2e86b72aa")} open={open} onCancel={() => setOpen(false)} footer={null}>
                <div className="space-y-4">
                    <Input.Search value={search} onChange={(event) => setSearch(event.target.value)} placeholder={translateStudio("studioCopy.sf71f18d701b2")} aria-label={translateStudio("studioCopy.se87508d2deed")} />
                    <p className="text-xs text-foreground/60">
                        {team.parentId ? translateStudio("studioCopy.sffb0e113598a", { p0: team.parentName }) : translateStudio("studioCopy.s49f7fba07264")}
                        {translateStudio("studioCopy.s6fa1a9cc341a")}
                    </p>
                    {candidates.isError ? <Alert type="error" title={candidates.error.message} /> : null}
                    {query && candidates.isFetching ? <p role="status">{translateStudio("studioCopy.sc37059a3d9df")}</p> : null}
                    {query && candidates.data?.length === 0 ? <p>{translateStudio("studioCopy.sbbacb9749f17")}</p> : null}
                    {candidates.data?.map((candidate) => (
                        <div key={candidate.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                            <div>
                                <strong>{candidate.displayName || candidate.username}</strong>
                                <p className="text-xs text-foreground/60">@{candidate.username}</p>
                            </div>
                            <Button size="small" disabled={candidate.status !== "available" || action.isPending} onClick={() => action.mutate({ kind: "invite", id: candidate.id })}>
                                {candidate.status === "member" ? translateStudio("studioCopy.s4ac953404a4e") : candidate.status === "pending" ? translateStudio("studioCopy.s251ef41b40d0") : translateStudio("studioCopy.s1955b265d568")}
                            </Button>
                        </div>
                    ))}
                </div>
            </AppModal>
        </div>
    );
}
