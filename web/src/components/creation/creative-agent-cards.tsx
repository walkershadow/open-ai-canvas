import { translate as translateStudio } from "@/i18n";
import { useId, useRef, useState } from "react";
import { Alert, Button, Checkbox, Dropdown, Input, Popover, Radio, Tag } from "antd";
import { AIMessageMarkdown } from "@/components/ai/ai-message-markdown";
import { validateCreativeAnswers, type CreativeAnswers, type CreativeAssetOption, type CreativePlan, type CreativeProposal, type CreativeQuestionRequest, type CreativeQuote } from "@/lib/creation/creative-agent-contract";
import "./creative-agent-cards.css";

export type CreativeQuestionCardProps = {
    request: CreativeQuestionRequest;
    answers: CreativeAnswers;
    onAnswersChange: (answers: CreativeAnswers) => void;
    onSubmit: (answers: CreativeAnswers) => void | Promise<void>;
    onModify?: () => void;
    assets: CreativeAssetOption[];
    busy?: boolean;
    disabled?: boolean;
    error?: string;
};
export function CreativeQuestionCard({ request, answers, onAnswersChange, onSubmit, onModify, assets, busy, disabled, error }: CreativeQuestionCardProps) {
    const [page, setPage] = useState(0);
    const [expanded, setExpanded] = useState(false);
    const detailId = useId();
    const [localError, setLocalError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const currentPage = Math.min(page, Math.max(request.questions.length - 1, 0));
    const question = request.questions[currentPage];
    if (!question) return null;
    const answer = answers[question.id] ?? { selected: [], custom: "" };
    const locked = request.status !== "pending" || busy || disabled || submitting;
    const options = question.type === "asset" ? assets : question.options;
    const archived = request.status !== "pending";
    const summary =
        request.questions
            .map((item) => {
                const value = answers[item.id];
                const choices = item.type === "asset" ? assets : item.options;
                return value ? [...value.selected.map((id) => choices.find((option) => option.id === id)?.label ?? translateStudio("studioCopy.s0153b9a2b470")), value.custom].filter(Boolean).join("、") : "";
            })
            .filter(Boolean)
            .join(" · ") || translateStudio("studioCopy.s3bd4566eb26e", { p0: request.questions.length });
    const change = (patch: Partial<typeof answer>) => {
        setLocalError("");
        onAnswersChange({ ...answers, [question.id]: { ...answer, ...patch } });
    };
    const move = (index: number) => {
        setPage(index);
        requestAnimationFrame(() => headingRef.current?.focus());
    };
    const submit = async () => {
        const invalid = validateCreativeAnswers(request, answers, assets);
        if (invalid) {
            setLocalError(invalid.message);
            move(request.questions.findIndex((item) => item.id === invalid.questionId));
            return;
        }
        setSubmitting(true);
        setLocalError("");
        try {
            await onSubmit(answers);
        } catch (cause) {
            setLocalError(cause instanceof Error ? cause.message : translateStudio("studioCopy.sa50b30d80304"));
        } finally {
            setSubmitting(false);
        }
    };
    return (
        <section className="creative-agent-card creative-agent-question-card" data-canvas-no-zoom data-canvas-wheel-scroll aria-label={translateStudio("studioCopy.s50cdc01083bd")}>
            {archived && (
                <div className="creative-agent-archive-row">
                    <span className="creative-agent-archive-summary" title={summary}>
                        {request.status === "submitted" ? translateStudio("studioCopy.s474c9878e5db") : translateStudio("studioCopy.s434203a723b4")} · {summary}
                    </span>
                    <Button type="text" size="small" aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpanded(!expanded)}>
                        {expanded ? translateStudio("studioCopy.safd4b783536b") : translateStudio("studioCopy.sdb8db0530432")}
                    </Button>
                    {onModify && (
                        <Button type="text" size="small" disabled={busy} onClick={onModify}>
                            {translateStudio("studioCopy.s37090f456516")}
                        </Button>
                    )}
                </div>
            )}
            {(!archived || expanded) && (
                <div id={detailId} className="creative-agent-card-content">
                    <div className="creative-agent-card-row creative-agent-overline">
                        <span>
                            {translateStudio("studioCopy.s54bc60a53a27")}
                            {currentPage + 1}/{request.questions.length}
                        </span>
                        <span className="creative-agent-step-dots" aria-hidden="true">
                            {request.questions.map((item, index) => (
                                <i key={item.id} data-current={index === currentPage} />
                            ))}
                        </span>
                    </div>
                    {request.status === "submitted" ? <Tag>{translateStudio("studioCopy.sbc37a6110a07")}</Tag> : request.status === "superseded" ? <Tag>{translateStudio("studioCopy.s0f37842b9119")}</Tag> : null}
                    <h3 ref={headingRef} tabIndex={-1}>
                        {question.title}
                    </h3>
                    {question.description && <p className="creative-agent-muted">{question.description}</p>}
                    <div className="creative-agent-options">
                        {options.map((option) => (
                            <label className="creative-agent-option" key={option.id} data-selected={answer.selected.includes(option.id)} data-disabled={Boolean(locked)}>
                                {question.type === "single" ? (
                                    <Radio checked={answer.selected.includes(option.id)} disabled={locked} onChange={() => change({ selected: [option.id], custom: "" })} />
                                ) : (
                                    <Checkbox
                                        checked={answer.selected.includes(option.id)}
                                        disabled={locked}
                                        onChange={(event) => change({ selected: event.target.checked ? [...answer.selected, option.id] : answer.selected.filter((id) => id !== option.id) })}
                                    />
                                )}
                                <span>
                                    <strong>{option.label}</strong>
                                    {option.description && <small>{option.description}</small>}
                                </span>
                            </label>
                        ))}
                    </div>
                    {question.type === "asset" && !assets.length && <p className="creative-agent-muted">{translateStudio("studioCopy.s134974f70841")}</p>}
                    {question.allowCustom && (
                        <label className="creative-agent-custom-answer">
                            <span>{question.type === "text" ? translateStudio("studioCopy.s1c22f8ac8c34") : translateStudio("studioCopy.scede2ba4bf4b")}</span>
                            <Input.TextArea
                                aria-label={question.type === "text" ? question.title : translateStudio("studioCopy.s50f6ec0b5a9a")}
                                value={answer.custom}
                                disabled={locked}
                                autoSize={{ minRows: 2, maxRows: 6 }}
                                onChange={(event) => change({ custom: event.target.value, ...(question.type === "single" ? { selected: [] } : {}) })}
                                placeholder={translateStudio("studioCopy.sad19094f0335")}
                            />
                        </label>
                    )}
                    {(error || localError) && <Alert type="error" title={error || localError} showIcon />}
                    <div className="creative-agent-actions">
                        <Button disabled={currentPage === 0} onClick={() => move(currentPage - 1)}>
                            {translateStudio("studioCopy.s39b1c2253dc3")}
                        </Button>
                        {currentPage < request.questions.length - 1 ? (
                            <Button type={archived ? "default" : "primary"} onClick={() => move(currentPage + 1)}>
                                {translateStudio("studioCopy.sf82c68c72b8f")}
                            </Button>
                        ) : (
                            !archived && (
                                <Button type="primary" disabled={locked} loading={busy || submitting} onClick={() => void submit()}>
                                    {translateStudio("studioCopy.s0c1762dddc4f")}
                                </Button>
                            )
                        )}
                        {!question.required && !locked && (
                            <Button
                                type="text"
                                onClick={() => {
                                    change({ selected: [], custom: "" });
                                    if (currentPage < request.questions.length - 1) move(currentPage + 1);
                                }}
                            >
                                {translateStudio("studioCopy.sfc50a99caae0")}
                            </Button>
                        )}
                    </div>
                    {request.status === "submitted" && (
                        <p className="creative-agent-muted">
                            {[...answer.selected.map((id) => options.find((option) => option.id === id)?.label ?? translateStudio("studioCopy.s0153b9a2b470")), answer.custom].filter(Boolean).join("、") || translateStudio("studioCopy.s71e95b289aad")}
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}

export type CreativeProposalCardProps = { proposal: CreativeProposal; onApprove: () => void; onModify: () => void; onRedirect: () => void; busy?: boolean; disabled?: boolean; archived?: boolean; modifiable?: boolean };
export function CreativeProposalCard({ proposal, onApprove, onModify, onRedirect, busy, disabled, archived, modifiable }: CreativeProposalCardProps) {
    const [detailExpanded, setDetailExpanded] = useState(false);
    const [archivedExpanded, setArchivedExpanded] = useState(false);
    const expanded = archived ? archivedExpanded : detailExpanded;
    const setExpanded = archived ? setArchivedExpanded : setDetailExpanded;
    const detailId = useId();
    return (
        <section className="creative-agent-card creative-agent-proposal-card" data-canvas-no-zoom data-canvas-wheel-scroll aria-label={translateStudio("studioCopy.s9d4ad921e492")}>
            {archived ? (
                <div className="creative-agent-archive-row">
                    <strong className="creative-agent-archive-summary" title={proposal.title}>
                        {proposal.title} · v{proposal.version}
                    </strong>
                    <Button type="text" size="small" aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpanded(!expanded)}>
                        {expanded ? translateStudio("studioCopy.s8d0be4253e9f") : translateStudio("studioCopy.s45e8ee82b3bb")}
                    </Button>
                    {modifiable && (
                        <Button type="text" size="small" disabled={disabled || busy} onClick={onModify}>
                            {translateStudio("studioCopy.s37090f456516")}
                        </Button>
                    )}
                </div>
            ) : (
                <div className="creative-agent-card-row creative-agent-overline">
                    <span>{translateStudio("studioCopy.s9d4ad921e492")}</span>
                    <span>
                        {translateStudio("studioCopy.s5f76b2bf82dd")}
                        {proposal.version}
                    </span>
                </div>
            )}
            {(!archived || expanded) && (
                <>
                    <h3>{proposal.title}</h3>
                    <p className="creative-agent-proposal-summary">{proposal.summary}</p>
                    {proposal.deliverables.length > 0 && (
                        <ul className="creative-agent-deliverables">
                            {proposal.deliverables.map((item, index) => (
                                <li key={index}>
                                    <span>
                                        {translateStudio("studioCopy.sfaa3e87e26be")}
                                        {index + 1}
                                    </span>
                                    <strong>{item}</strong>
                                </li>
                            ))}
                        </ul>
                    )}
                    {!archived && (
                        <Button className="creative-agent-detail-toggle" aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpanded(!expanded)}>
                            {expanded ? translateStudio("studioCopy.s36a91187366d") : translateStudio("studioCopy.s3d6411aaece7")}
                        </Button>
                    )}
                    {expanded && (
                        <div id={detailId} className="creative-agent-detail">
                            <AIMessageMarkdown>{proposal.markdown}</AIMessageMarkdown>
                        </div>
                    )}
                    {!archived && (
                        <>
                            <div className="creative-agent-scope-note">{translateStudio("studioCopy.sc530000dde74")}</div>
                            <div className="creative-agent-actions creative-agent-primary-actions">
                                <Button type="primary" loading={busy} disabled={disabled || busy} onClick={onApprove}>
                                    {translateStudio("studioCopy.s736ef4e0ba0b")}
                                </Button>
                                <Button disabled={disabled || busy} onClick={onModify}>
                                    {translateStudio("studioCopy.s37090f456516")}
                                </Button>
                                <Dropdown menu={{ items: [{ key: "redirect", label: translateStudio("studioCopy.s2d71baa550e8") }], onClick: onRedirect }} trigger={["click"]} disabled={disabled || busy}>
                                    <Button disabled={disabled || busy}>{translateStudio("studioCopy.s38844b135cf7")}</Button>
                                </Dropdown>
                            </div>
                        </>
                    )}
                </>
            )}
        </section>
    );
}

const stepLabels = {
    pending: translateStudio("studioCopy.s5b715411b1f9"),
    running: translateStudio("studioCopy.s694b71bc8013"),
    waiting: translateStudio("studioCopy.se47bea01c46d"),
    completed: translateStudio("studioCopy.sf28461bb49c8"),
    failed: translateStudio("studioCopy.s28384d7afd2e"),
    cancelled: translateStudio("studioCopy.sa37778f17c5f"),
};
export function CreativePlanBar({ plan, onLocateNode }: { plan?: CreativePlan | null; onLocateNode?: (nodeId: string) => void }) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const panelId = useId();
    if (!plan?.steps.length) return null;
    const completed = plan.steps.filter((step) => step.status === "completed").length;
    const running = plan.steps.filter((step) => step.status === "running").length;
    const current = plan.steps.find((step) => step.status === "running" || step.status === "waiting" || step.status === "failed");
    const close = () => {
        setOpen(false);
        requestAnimationFrame(() => trigger.current?.focus());
    };
    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) trigger.current?.focus();
            }}
            afterOpenChange={(next) => {
                if (next) panel.current?.focus();
            }}
            placement="top"
            trigger="click"
            content={
                <div
                    id={panelId}
                    ref={panel}
                    tabIndex={-1}
                    className="creative-agent-plan"
                    data-canvas-no-zoom
                    data-canvas-wheel-scroll
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            event.stopPropagation();
                            close();
                        }
                    }}
                >
                    <div className="creative-agent-card-row">
                        <strong>{translateStudio("studioCopy.s62a5eeb078a7")}</strong>
                        <Button size="small" onClick={close}>
                            {translateStudio("studioCopy.safd4b783536b")}
                        </Button>
                    </div>
                    <ol>
                        {plan.steps.map((step) => (
                            <li key={step.id} data-status={step.status}>
                                <div className="creative-agent-card-row">
                                    <strong>{step.title}</strong>
                                    <Tag>{stepLabels[step.status]}</Tag>
                                </div>
                                {step.detail && <p>{step.detail}</p>}
                                {onLocateNode &&
                                    step.nodeIds?.map((id, index) => (
                                        <Button key={id} type="link" onClick={() => onLocateNode(id)}>
                                            {translateStudio("studioCopy.sbd8729fe90d9")}
                                            {index + 1}
                                        </Button>
                                    ))}
                            </li>
                        ))}
                    </ol>
                </div>
            }
        >
            <Button
                ref={trigger}
                className="creative-agent-plan-trigger"
                aria-label={translateStudio("studioCopy.sf36a56f5680c")}
                aria-expanded={open}
                aria-controls={panelId}
                onKeyDown={(event) => {
                    if (event.key === "Escape") close();
                }}
            >
                <span className="creative-agent-plan-count">
                    {completed}/{plan.steps.length}
                </span>
                <span className="creative-agent-plan-current">
                    {running > 1 ? translateStudio("studioCopy.s1459a038ed52", { p0: running }) : current ? current.title : completed === plan.steps.length ? translateStudio("studioCopy.sdfc370785694") : translateStudio("studioCopy.sf36a56f5680c")}
                </span>
                <span className="creative-agent-plan-chevron" aria-hidden="true">
                    {open ? "⌄" : "⌃"}
                </span>
            </Button>
        </Popover>
    );
}

export function CreativeQuoteCard({ quote, onApprove, onRefresh, busy, disabled }: { quote: CreativeQuote; onApprove: () => void; onRefresh?: () => void; busy?: boolean; disabled?: boolean }) {
    const quantity = quote.items.reduce((total, item) => total + item.quantity, 0);
    return (
        <section className="creative-agent-card creative-agent-quote-card" aria-label={translateStudio("studioCopy.s6b6bd48f643e")} data-canvas-no-zoom data-canvas-wheel-scroll>
            <div className="creative-agent-overline">{translateStudio("studioCopy.s02161e5e664f")}</div>
            <h3>{quote.title}</h3>
            <div className="creative-agent-quote-total">
                <span>
                    {translateStudio("studioCopy.se709351067cc")}
                    {quantity}
                    {translateStudio("studioCopy.s63cf44022c7e")}
                </span>
                <strong>{quote.amountLabel}</strong>
            </div>
            <details className="creative-agent-quote-details">
                <summary>{translateStudio("studioCopy.s3046b8608852")}</summary>
                <div className="creative-agent-card-content">
                    <ul className="creative-agent-quote-items">
                        {quote.items.map((item) => (
                            <li key={item.id}>
                                <div>
                                    <strong>{item.label}</strong>
                                    <span>
                                        {item.model} · {item.specification}
                                    </span>
                                </div>
                                <b>× {item.quantity}</b>
                            </li>
                        ))}
                    </ul>
                    <p className="creative-agent-muted">{quote.basis}</p>
                    {quote.expiresAt && (
                        <p>
                            {translateStudio("studioCopy.s4874fa5d4b3a")}
                            {quote.expiresAt}
                        </p>
                    )}
                    {quote.approvedQuantity !== undefined && (
                        <p>
                            {translateStudio("studioCopy.sb42cb548c1d4")}
                            {quote.approvedQuantity}
                            {translateStudio("studioCopy.s49ccde43a154")}
                        </p>
                    )}
                    {onRefresh && (
                        <Button className="creative-agent-detail-toggle" type="text" disabled={disabled || busy} onClick={onRefresh}>
                            {translateStudio("studioCopy.sd88ad412ac03")}
                        </Button>
                    )}
                </div>
            </details>
            {quote.externalBilling && <p>{translateStudio("studioCopy.s74aedc58b755")}</p>}
            <div className="creative-agent-actions creative-agent-primary-actions">
                <Button type="primary" loading={busy} disabled={disabled || busy} onClick={onApprove}>
                    {translateStudio("studioCopy.s9bf377865db5")}
                    {quote.amountLabel}
                </Button>
            </div>
        </section>
    );
}
