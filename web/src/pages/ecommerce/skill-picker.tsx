import { translate as translateStudio } from "@/i18n";
import { useUserStore } from "@/stores/use-user-store";
import { useSkillAdministrationAccess, useSkillLibraryAccess } from "@/lib/skill-access";
import { App, Button, Checkbox, Input, Modal, Segmented } from "antd";
import { BookOpen, RefreshCw, Search, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { addSkill, installSkillUpload, listAddedSkills, listSkills, type Skill } from "@/services/api/skills";
import { curationQuery, matchesCuration, useSkillCuration } from "@/components/skills/skill-curation-browser";
import { fallbackSkillCategories } from "@/pages/skills/skill-catalog";
import { getActiveUserScope } from "@/lib/user-scope";

type Props = { selected: string[]; onChange: (ids: string[]) => void; disabled?: boolean };

export function EcommerceSkillPicker(props: Props) {
    const allowed = useSkillLibraryAccess();
    const hydrated = useUserStore((state) => state.hydrated);
    const userId = useUserStore((state) => state.user?.id);
    useEffect(() => {
        if (hydrated && !allowed && props.selected.length) props.onChange([]);
    }, [allowed, hydrated, props.selected, props.onChange]);
    return allowed ? <AuthorizedEcommerceSkillPicker key={userId} {...props} /> : null;
}

function AuthorizedEcommerceSkillPicker({ selected, onChange, disabled }: Props) {
    const canManage = useSkillAdministrationAccess();
    const { message } = App.useApp();
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<"mine" | "public">("mine");
    const [query, setQuery] = useState("");
    const [category, setCategory] = useState("");
    const { curation, error: curationError, retry: retryCuration } = useSkillCuration(open);
    const [installed, setInstalled] = useState<Skill[]>([]);
    const [market, setMarket] = useState<Skill[]>([]);
    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(false);
    const [installing, setInstalling] = useState("");
    const [uploading, setUploading] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);
    const uploadLock = useRef(false);
    const selection = useRef(selected);
    selection.current = selected;
    const ownerScope = useRef(getActiveUserScope());
    const mounted = useRef(false);
    const isCurrent = useCallback(() => mounted.current && getActiveUserScope() === ownerScope.current, []);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    const refresh = useCallback(async () => {
        if (!isCurrent()) return;
        const result = await listAddedSkills();
        if (!isCurrent()) return;
        setInstalled(result.skills.filter((skill) => skill.isAdded));
    }, [isCurrent]);
    useEffect(() => {
        if (!open) return;
        void refresh().catch((cause) => {
            if (isCurrent()) message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.s81b7339ecb82"));
        });
    }, [open, refresh, isCurrent]);
    useEffect(() => {
        if (!open || tab !== "public") return;
        let active = true;
        setLoading(true);
        const timer = window.setTimeout(() => {
            if (!isCurrent()) return;
            void listSkills({ scope: "public", search: query.trim(), pageSize: 30, page: 1, ...(curation?.enabled ? curationQuery(curation, category) : category ? { tag: category } : {}) })
                .then((result) => {
                    if (!active || !isCurrent()) return;
                    setMarket(result.skills);
                    setOffset(result.nextOffset);
                    setHasMore(result.hasMore);
                })
                .catch((cause) => {
                    if (active && isCurrent()) message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.s0a451ba8ef05"));
                })
                .finally(() => {
                    if (active && isCurrent()) setLoading(false);
                });
        }, 250);
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [open, tab, query, category, curation, isCurrent]);
    const filtered =
        tab === "mine"
            ? installed.filter((skill) => `${skill.skillName} ${skill.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()) && (curation?.enabled ? matchesCuration(skill, curation, category) : !category || skill.tag === category))
            : market;
    const categories = !curation
        ? []
        : curation.enabled
          ? (curation.roots || [])
                .filter((root) => root.enabled)
                .flatMap((root) => [{ id: `root:${root.id}`, name: root.name, child: false }, ...curation.categories.filter((item) => item.enabled && item.rootTag === root.id).map((item) => ({ id: item.id, name: item.name, child: true }))])
          : fallbackSkillCategories.map((item) => ({ id: item.value, name: item.label, child: false }));
    const toggle = (id: string) => {
        const current = selection.current;
        if (current.includes(id)) onChange(current.filter((value) => value !== id));
        else if (current.length < 8) onChange([...current, id]);
        else message.warning(translateStudio("studioCopy.s17997feb6152"));
    };
    const install = async (skill: Skill) => {
        if (!isCurrent()) return;
        setInstalling(skill.skillId);
        try {
            await addSkill(skill.skillId);
            if (!isCurrent()) return;
            await refresh();
            if (!isCurrent()) return;
            toggle(skill.skillId);
            message.success(translateStudio("studioCopy.s5f8982897f16", { p0: skill.skillName }));
        } catch (cause) {
            if (isCurrent()) message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.s5af119dcf413"));
        } finally {
            if (isCurrent()) setInstalling("");
        }
    };
    const loadMore = async () => {
        if (!isCurrent()) return;
        setLoading(true);
        try {
            const result = await listSkills({ scope: "public", search: query.trim(), pageSize: 30, page: Math.floor(offset / 30) + 1, ...(curation?.enabled ? curationQuery(curation, category) : category ? { tag: category } : {}) });
            if (!isCurrent()) return;
            setMarket((current) => [...current, ...result.skills.filter((skill) => !current.some((item) => item.skillId === skill.skillId))]);
            setOffset(result.nextOffset);
            setHasMore(result.hasMore);
        } catch (cause) {
            if (isCurrent()) message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.sc0fc326fadc1"));
        } finally {
            if (isCurrent()) setLoading(false);
        }
    };
    const upload = async (file: File) => {
        if (!canManage || uploadLock.current || disabled || !isCurrent()) return;
        if (!/\.(md|markdown|zip)$/i.test(file.name)) {
            message.error(translateStudio("studioCopy.s3afbdcf076eb"));
            return;
        }
        if (file.size > 20 * 1024 * 1024) {
            message.error(translateStudio("studioCopy.s364481e1c9a0"));
            return;
        }
        if (selection.current.length >= 8) {
            message.warning(translateStudio("studioCopy.se99cebd988ac"));
            return;
        }
        uploadLock.current = true;
        setUploading(true);
        try {
            const { skill } = await installSkillUpload({ file, sourceType: /\.zip$/i.test(file.name) ? "zip" : "markdown", tag: "others", isPrivate: true });
            // Only attach completion to the project/account that started this upload.
            if (!isCurrent()) return;
            const canSelect = selection.current.includes(skill.skillId) || selection.current.length < 8;
            if (!selection.current.includes(skill.skillId) && canSelect) onChange([...selection.current, skill.skillId]);
            setInstalled((current) => [skill, ...current.filter((item) => item.skillId !== skill.skillId)]);
            setTab("mine");
            setQuery("");
            setCategory("");
            message.success(canSelect ? translateStudio("studioCopy.s067806d4d1c6") : translateStudio("studioCopy.s975822b55173"));
        } catch (cause) {
            if (isCurrent()) message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.s8c6f6357ed81"));
        } finally {
            uploadLock.current = false;
            if (isCurrent()) setUploading(false);
        }
    };
    return (
        <div className="ecommerce-field">
            <span>{translateStudio("studioCopy.s335f433e0f3e")}</span>
            <Button block icon={<BookOpen size={15} />} disabled={disabled} onClick={() => setOpen(true)}>
                {selected.length ? translateStudio("studioCopy.s3db857a98a08", { p0: selected.length }) : translateStudio("studioCopy.s4b274f464305")}
            </Button>
            {canManage ? (
                <>
                    <input
                        ref={fileInput}
                        type="file"
                        accept=".md,.markdown,.zip"
                        hidden
                        aria-label={translateStudio("studioCopy.sb7245147574c")}
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void upload(file);
                        }}
                    />
                    <Button block icon={<Upload size={15} />} disabled={disabled || selected.length >= 8} loading={uploading} onClick={() => fileInput.current?.click()}>
                        {translateStudio("studioCopy.scc2d1eb6e905")}
                    </Button>
                    <small className="ecommerce-model-note">{translateStudio("studioCopy.s60dff9a3f21e")}</small>
                </>
            ) : null}
            {selected.length ? <small className="ecommerce-model-note">{translateStudio("studioCopy.sb9a564c2c124")}</small> : null}
            <Modal title={translateStudio("studioCopy.s24f92e8b35c1")} open={open} onCancel={() => setOpen(false)} footer={<Button onClick={() => setOpen(false)}>{translateStudio("studioCopy.sc0b3fbff51cc")}</Button>} width={780} destroyOnHidden>
                <div className="ecommerce-skill-controls">
                    <Segmented
                        value={tab}
                        options={[
                            { label: translateStudio("studioCopy.s39fb7daad7f4", { p0: installed.length }), value: "mine" },
                            { label: translateStudio("studioCopy.s3e4438ed6468"), value: "public" },
                        ]}
                        onChange={(value) => {
                            setTab(value as "mine" | "public");
                            setQuery("");
                        }}
                    />
                    <Button aria-label={translateStudio("studioCopy.sef6c99d11063")} icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
                </div>
                <Input
                    prefix={<Search size={15} />}
                    aria-label={translateStudio("studioCopy.s4ce2f89fe6fb")}
                    placeholder={translateStudio("studioCopy.s72342e2d0071")}
                    value={query}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        if (event.target.value) setCategory("");
                    }}
                />
                {curationError ? (
                    <Button type="link" onClick={retryCuration}>
                        {translateStudio("studioCopy.s277019fae4cc")}
                    </Button>
                ) : null}
                <div className="ecommerce-skill-browser">
                    <nav className="ecommerce-skill-categories" aria-label={translateStudio("studioCopy.s63443790ce09")}>
                        <strong>{translateStudio("studioCopy.s63443790ce09")}</strong>
                        <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>
                            {translateStudio("studioCopy.se7b1605b4942")}
                        </button>
                        {categories.map((item) => (
                            <button
                                type="button"
                                className={item.child ? "is-child" : undefined}
                                key={item.id}
                                aria-pressed={category === item.id}
                                onClick={() => {
                                    setCategory(item.id);
                                    setQuery("");
                                }}
                            >
                                {item.name}
                            </button>
                        ))}
                    </nav>
                    <div className="ecommerce-skill-list">
                        {tab === "mine"
                            ? selected
                                  .filter((id) => !installed.some((skill) => skill.skillId === id))
                                  .map((id) => (
                                      <div className="ecommerce-skill-row" key={id}>
                                          <div>
                                              <strong>{translateStudio("studioCopy.s3f92359b419c")}</strong>
                                              <small>{translateStudio("studioCopy.s44dfd62087fe")}</small>
                                          </div>
                                          <Button size="small" onClick={() => toggle(id)}>
                                              {translateStudio("studioCopy.s6135d4159e89")}
                                          </Button>
                                      </div>
                                  ))
                            : null}
                        {filtered.map((skill) => (
                            <div className="ecommerce-skill-row" key={skill.skillId}>
                                <div>
                                    <strong>{skill.skillName}</strong>
                                    <small>{skill.description || translateStudio("studioCopy.s71083097a94f")}</small>
                                </div>
                                {installed.some((item) => item.skillId === skill.skillId) ? (
                                    <Checkbox checked={selected.includes(skill.skillId)} disabled={!selected.includes(skill.skillId) && selected.length >= 8} onChange={() => toggle(skill.skillId)}>
                                        {translateStudio("studioCopy.scdfd0b34e491")}
                                    </Checkbox>
                                ) : (
                                    <Button size="small" loading={installing === skill.skillId} disabled={selected.length >= 8} onClick={() => void install(skill)}>
                                        {translateStudio("studioCopy.sd92dfc4e9b0b")}
                                    </Button>
                                )}
                            </div>
                        ))}
                        {!filtered.length && !loading ? <p className="ecommerce-skill-empty">{tab === "mine" ? translateStudio("studioCopy.sa50965847c1d") : translateStudio("studioCopy.s1e3e493d0d9a")}</p> : null}
                    </div>
                </div>
                {tab === "public" && hasMore ? (
                    <Button block loading={loading} onClick={() => void loadMore()}>
                        {translateStudio("studioCopy.saf90a08fec8e")}
                    </Button>
                ) : null}
                <p className="ecommerce-skill-count">
                    {translateStudio("studioCopy.sbeade09e9a1c")} {selected.length} {translateStudio("studioCopy.s7db56679b7bf")}
                </p>
            </Modal>
        </div>
    );
}
