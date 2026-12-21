"use client";

import { useAuth } from "@clerk/nextjs";
import { useState } from "react";
import { parseRules, type Rules } from "./billingRules";
import s from "./PosContent.module.css";

export type RuleData = { rules: Rules; owner: boolean; outletId: string };
export async function requestRules(outletId: string, getToken: () => Promise<string | null>, input?: Rules, signal?: AbortSignal): Promise<RuleData> {
    const base = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
    if (!base || !/^[a-f0-9]{24}$/i.test(outletId)) throw Error("Check your outlet and API configuration.");
    const token = await getToken();
    if (!token) throw Error("Sign in again.");
    const response = await fetch(base + "/api/outlets/" + outletId + "/pos/billing-settings", {
        method: input ? "PUT" : "GET", cache: "no-store", signal,
        headers: { Authorization: "Bearer " + token, ...(input && { "Content-Type": "application/json" }) },
        body: input ? JSON.stringify(input) : undefined,
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || json?.success !== true || json.data?.outletId !== outletId || typeof json.data?.owner !== "boolean") {
        throw Error(json?.message || "Could not load billing settings. Check the backend.");
    }
    return { outletId, owner: json.data.owner, rules: parseRules(json.data.rules) };
}
function percent(text: string) {
    if (!/^[0-9]{1,3}(?:\.[0-9]{1,2})?$/.test(text.trim())) throw Error("Use 0–100 with up to two decimal places.");
    const value = Math.round(Number(text) * 100);
    if (value > 10000) throw Error("Percentages cannot exceed 100.");
    return value;
}
export function RuleEditor({ data, apply }: { data: RuleData; apply: (next: RuleData) => void }) {
    const { getToken } = useAuth();
    const { rules, owner, outletId } = data;
    const [mode, setMode] = useState(rules.taxMode);
    const [tax, setTax] = useState(String(rules.taxBps / 100));
    const [limit, setLimit] = useState(String(rules.maxDiscountBps / 100));
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    async function run(save: boolean) {
        if (busy) return;
        setBusy(true);
        setNotice("");
        try {
            const input = save ? { version: rules.version, taxMode: mode,
                taxBps: mode === "Off" ? 0 : percent(tax), maxDiscountBps: percent(limit) } : undefined;
            const next = await requestRules(outletId, getToken, input);
            apply(next);
            setMode(next.rules.taxMode);
            setTax(String(next.rules.taxBps / 100));
            setLimit(String(next.rules.maxDiscountBps / 100));
            setNotice(save ? "Saved for all outlets. This draft was recalculated." : "Settings reloaded.");
        } catch (e) { setNotice(e instanceof Error ? e.message : "Check billing settings."); }
        finally { setBusy(false); }
    }
    return <details className="mb-3 rounded-xl border border-border p-3 text-sm">
        <summary className="cursor-pointer font-bold">Billing settings · All outlets</summary>
        <p>Current tax {rules.taxMode === "Off" ? "off" : rules.taxBps / 100 + "% " + rules.taxMode.toLowerCase()} · Discount limit {rules.maxDiscountBps / 100}%</p>
        {owner && <fieldset className={s.fulfilment} disabled={busy}>
            <legend>Tax on discounted items</legend>
            <div className={s.modeChoice}>{(["Off", "Added", "Included"] as const).map(v =>
                <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)}>{v}</button>)}</div>
            {mode !== "Off" && <label>Tax rate (%)<input inputMode="decimal" value={tax} onChange={e => setTax(e.target.value)} /></label>}
            <label>Maximum discount (%)<input inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} /></label>
            <p>Applies to fixed and percentage discounts. Set 0 to disable discounts. Delivery charges stay separate.</p>
            <button type="button" className={s.primary} onClick={() => run(true)}>Save for all outlets</button>
        </fieldset>}
        <button type="button" className={s.clearDetails} disabled={busy} onClick={() => run(false)}>Reload settings</button>
        <p role="status">{busy ? "Updating…" : notice}</p>
    </details>;
}
