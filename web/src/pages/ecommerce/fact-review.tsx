import { translate as translateStudio } from "@/i18n";
import { Button, Input } from "antd";
import { useState } from "react";
import "./fact-review.css";

export function CommerceFactReview({ facts, onApply, onExclude, excludeLabel }: { facts: string[]; onApply: (verified: string) => void; onExclude: () => void; excludeLabel?: string }) {
    const [verified, setVerified] = useState("");
    if (!facts.length) return null;
    return (
        <div className="ecommerce-fact-review">
            <strong>{translateStudio("studioCopy.s0ae16850b87f")}</strong>
            <ul>
                {facts.map((fact, index) => (
                    <li key={index}>{fact}</li>
                ))}
            </ul>
            <label>
                {translateStudio("studioCopy.s1bef01b0d1b6")}
                <Input.TextArea rows={3} value={verified} placeholder={translateStudio("studioCopy.s829dfad3e4f8")} onChange={(event) => setVerified(event.target.value)} />
            </label>
            <p>{translateStudio("studioCopy.sd9d2de2feabc")}</p>
            <Button size="small" disabled={!verified.trim()} onClick={() => onApply(verified.trim())}>
                {translateStudio("studioCopy.s82edca453e66")}
            </Button>{" "}
            <Button size="small" onClick={onExclude}>
                {excludeLabel || translateStudio("studioCopy.s70abf15b443f")}
            </Button>
        </div>
    );
}
