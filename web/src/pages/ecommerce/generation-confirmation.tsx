import { translate as translateStudio } from "@/i18n";
import { Button, Modal } from "antd";
import { useRef, useState } from "react";
import type { EcommerceDraft, EcommercePlan } from "@/services/api/ecommerce";
import { assertCommerceClaimsGrounded, assertCommercePlanCurrent, excludeCommerceFacts } from "./planner";
import { CommerceFactReview } from "./fact-review";

export function GenerationConfirmation({
    plan,
    draft,
    busy,
    completed,
    label,
    onConfirm,
    onSupplement,
}: {
    plan: EcommercePlan;
    draft: EcommerceDraft;
    busy: boolean;
    completed: boolean;
    label?: string;
    onConfirm: (reviewed: EcommercePlan) => Promise<void>;
    onSupplement: (value: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState("");
    const locked = useRef(false);
    const remaining = plan.images.filter((image) => !image.taskId).length;
    const submit = async (reviewed: EcommercePlan) => {
        if (locked.current) return;
        locked.current = true;
        setConfirming(true);
        setError("");
        try {
            assertCommercePlanCurrent(reviewed, draft);
            assertCommerceClaimsGrounded(reviewed, draft);
            await onConfirm(reviewed);
            setOpen(false);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.sdbd0897dd53a"));
        } finally {
            locked.current = false;
            setConfirming(false);
        }
    };
    return (
        <>
            {error ? (
                <p className="ecommerce-confirmation-note" role="alert">
                    {error}
                </p>
            ) : null}
            {!completed && plan.uncertainFacts.length ? (
                <p className="ecommerce-confirmation-note">
                    {translateStudio("studioCopy.s90ce0f66f094")} {plan.uncertainFacts.length} {translateStudio("studioCopy.s95bf935f23cb")}
                </p>
            ) : null}
            <Button
                type="primary"
                block
                loading={busy || confirming}
                disabled={busy || completed}
                onClick={() => {
                    setError("");
                    try {
                        assertCommercePlanCurrent(plan, draft);
                    } catch (cause) {
                        setError((cause as Error).message);
                        return;
                    }
                    if (plan.uncertainFacts.length) setOpen(true);
                    else void submit(plan);
                }}
            >
                {label ||
                    (completed ? translateStudio("studioCopy.sea1044031e62") : remaining < plan.images.length ? translateStudio("studioCopy.sbf387d91bb24", { p0: remaining }) : translateStudio("studioCopy.sb9961a4e6967", { p0: plan.images.length }))}
            </Button>
            <Modal
                title={translateStudio("studioCopy.s219004c1c9e8")}
                open={open}
                footer={null}
                onCancel={() => {
                    if (!confirming) setOpen(false);
                }}
                closable={!confirming}
                maskClosable={!confirming}
            >
                <p>{translateStudio("studioCopy.sbcd5671f4d68")}</p>
                {error ? (
                    <p className="ecommerce-confirmation-note" role="alert">
                        {error}
                    </p>
                ) : null}
                <div inert={confirming}>
                    <CommerceFactReview
                        facts={plan.uncertainFacts}
                        onApply={(value) => {
                            onSupplement(value);
                            setOpen(false);
                        }}
                        onExclude={() => void submit(excludeCommerceFacts(plan))}
                        excludeLabel={translateStudio("studioCopy.s62b8b9d07d4a")}
                    />
                </div>
                {confirming ? <p role="status">{translateStudio("studioCopy.s9ce9f7db2016")}</p> : null}
            </Modal>
        </>
    );
}
