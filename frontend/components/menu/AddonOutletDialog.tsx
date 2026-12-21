"use client";

import { addonApi } from "@/lib/addonApi";
import { paiseToInput, rupeesToPaise } from "@/lib/currency";
import type { AddonOptionOverride, OutletAddonData, OutletAddonSettings } from "@/types/addon";
import { useAuth } from "@clerk/nextjs";
import { RotateCcw, Store, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Props = {
    outletId: string; outletName: string; groupId: string;
    close: () => void; saved: (message: string) => void;
};
type Row = Omit<AddonOptionOverride, "pricePaise"> & { price: string };
type Draft = { isAvailable: boolean; isOutOfStock: boolean; rows: Row[] };
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-button border border-border bg-white px-3 text-sm font-bold hover:bg-cream disabled:opacity-50";
const money = (paise: number) => paise === 0 ? "Free" : "₹" + paiseToInput(paise);
const message = (e: unknown) => e instanceof Error ? e.message : "Could not confirm settings.";

function draftFor(data: OutletAddonData, reset = false): Draft {
    const settings = reset ? undefined : data.settings;
    const map = new Map(settings?.optionOverrides.map(row => [row.optionId, row] as const));
    return {
        isAvailable: settings?.isAvailable ?? true,
        isOutOfStock: settings?.isOutOfStock ?? false,
        rows: data.effective.options.map(({ optionId }) => {
            const row = map.get(optionId);
            return {
                optionId,
                price: row?.pricePaise == null ? "" : row.pricePaise === 0 ? "0" : paiseToInput(row.pricePaise),
                isAvailable: row?.isAvailable ?? true,
                isOutOfStock: row?.isOutOfStock ?? false,
            };
        }),
    };
}

function parsePrice(text: string): number | null | undefined {
    const value = text.trim();
    if (!value) return null;
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return undefined;
    if (/^0+(?:\.0{1,2})?$/.test(value)) return 0;
    try {
        const n = rupeesToPaise(value);
        if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0) return n;
    } catch { return undefined; }
    return undefined;
}

function payload(data: OutletAddonData, draft: Draft): OutletAddonSettings {
    const optionOverrides: AddonOptionOverride[] = [];
    for (const { price, ...row } of draft.rows) {
        const pricePaise = parsePrice(price);
        if (pricePaise === undefined) throw Error("Check the highlighted prices.");
        if (pricePaise !== null || !row.isAvailable || row.isOutOfStock) {
            optionOverrides.push({ ...row, pricePaise });
        }
    }
    return {
        groupVersion: data.settings.groupVersion,
        settingsVersion: data.settings.settingsVersion,
        isAvailable: draft.isAvailable, isOutOfStock: draft.isOutOfStock, optionOverrides,
    };
}

function Flags({ value, change }: {
    value: Pick<Draft, "isAvailable" | "isOutOfStock">;
    change: (patch: Partial<Pick<Draft, "isAvailable" | "isOutOfStock">>) => void;
}) {
    return <div className="flex flex-wrap justify-between gap-x-3 text-sm font-semibold">
        <label className="flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" className="size-5 accent-green-800"
            checked={value.isAvailable} onChange={e => change({ isAvailable: e.target.checked })} />Enabled</label>
        <label className="flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" className="size-5 accent-tomato"
            checked={value.isOutOfStock} onChange={e => change({ isOutOfStock: e.target.checked })} />Out of stock</label>
    </div>;
}

export default function AddonOutletDialog({ outletId, outletName, groupId, close, saved }: Props) {
    const { getToken } = useAuth();
    const getter = useRef(getToken);
    const dialog = useRef<HTMLDialogElement>(null);
    const saving = useRef(false);
    const [data, setData] = useState<OutletAddonData | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const branch = outletName?.trim() || outletId;
    useEffect(() => { getter.current = getToken; }, [getToken]);
    useEffect(() => {
        const node = dialog.current;
        node?.showModal();
        return () => node?.close();
    }, []);
    useEffect(() => {
        const ctrl = new AbortController();
        addonApi(outletId, () => getter.current()).getOutletAddonSettings(groupId, ctrl.signal)
            .then(({ data: result }) => {
                if (ctrl.signal.aborted) return;
                const initial = draftFor(result);
                setData(result);
                setDraft(initial);
            })
            .catch(err => { if (!ctrl.signal.aborted) setError(message(err)); });
        return () => ctrl.abort();
    }, [outletId, groupId, attempt]);

    const dirty = !!data && !!draft && JSON.stringify(draft) !== JSON.stringify(draftFor(data));
    const valid = draft?.rows.every(row => parsePrice(row.price) !== undefined);
    function updateRow(index: number, patch: Partial<Row>) {
        setDraft(old => old && ({ ...old, rows: old.rows.map((r, i) => i === index ? { ...r, ...patch } : r) }));
    }
    async function save() {
        if (!data || !draft || !dirty || !valid || saving.current || error) return;
        saving.current = true;
        setBusy(true);
        try {
            const response = await addonApi(outletId, getToken).updateOutletAddonSettings(groupId, payload(data, draft));
            const group = response.data.effective;
            saved(group.name + " saved for " + branch + " · " +
                (group.canSelect ? group.availableCount + " available" : group.blocksProduct ? "Required group unavailable" : "Group unavailable"));
        } catch (err) {
            saving.current = false;
            setBusy(false);
            setError(message(err));
        }
    }
    return (
        <dialog ref={dialog} aria-labelledby="addon-outlet-title" onCancel={e => { e.preventDefault(); if (!saving.current) close(); }}
            className="m-auto w-[calc(100%-1.5rem)] max-w-xl rounded-card bg-white text-charcoal shadow-xl backdrop:bg-black/50">
            <div className="flex max-h-[90dvh] flex-col">
                <header className="flex items-start justify-between gap-3 border-b border-border p-4">
                    <div className="min-w-0">
                        <p className="flex items-center gap-2 wrap-break-word text-sm font-bold text-tomato"><Store size={16} />{branch}</p>
                        <h2 id="addon-outlet-title" className="font-anton text-2xl">Outlet settings</h2>
                        {data && <p className="wrap-break-word font-outfit font-bold">{data.effective.name}</p>}
                    </div>
                    <button type="button" aria-label="Close" disabled={busy} className={button} onClick={close}><X size={18} /></button>
                </header>
                <div className="min-h-0 space-y-4 overflow-y-auto p-4">
                    {!data && !error && <p role="status">Loading settings…</p>}
                    {data && draft && <fieldset disabled={busy || !!error} className="min-w-0 space-y-4">
                        <fieldset className="rounded-xl border border-border bg-cream px-4 py-2">
                            <legend className="font-outfit font-bold">Group availability</legend>
                            <Flags value={draft} change={patch => setDraft({ ...draft, ...patch })} />
                            <p className="text-sm text-muted">Only this outlet changes. {data.effective.minSelections > 0 ?
                                "Required group. Too few available options can block linked products." : "Customers can skip this group."}</p>
                            {data.effective.reason === "GROUP_INACTIVE" && <p className="text-sm text-tomato">This group is inactive across all outlets.</p>}
                        </fieldset>
                        <p className="text-sm text-muted">Leave a price blank to use the central price. Enter 0 for free. Outlet settings cannot enable centrally inactive options.</p>
                        {draft.rows.map((row, i) => {
                            const option = data.effective.options[i];
                            if (!option) return null;
                            const amount = parsePrice(row.price);
                            return <fieldset key={row.optionId} className="min-w-0 rounded-xl border border-border px-3 pb-1">
                                <legend className="max-w-full wrap-break-word px-1 font-outfit font-bold">{option.name}</legend>
                                <p className="mb-2 text-xs text-muted">Saved · {option.canSelect ? "Available" : option.reason?.toLowerCase().replaceAll("_", " ")} · {money(option.pricePaise)}</p>
                                <div className="grid grid-cols-2 items-end gap-3 text-sm">
                                    <label>Outlet price (₹)<input inputMode="decimal" placeholder="Default" value={row.price}
                                        aria-invalid={amount === undefined} onChange={e => updateRow(i, { price: e.target.value })}
                                        className="mt-1 block w-full rounded-lg border border-border bg-cream px-3 py-2 text-base aria-invalid:border-tomato" /></label>
                                    <div className="min-w-0 wrap-break-word">Central · {money(option.basePricePaise)}
                                        <p className="font-bold text-tomato">{amount === undefined ? "Invalid price" : "After save · " + money(amount ?? option.basePricePaise)}</p>
                                    </div>
                                </div>
                                <Flags value={row} change={patch => updateRow(i, patch)} />
                            </fieldset>;
                        })}
                        <button type="button" className={button} onClick={() => setDraft(draftFor(data, true))}>
                            <RotateCcw size={16} />Reset to defaults
                        </button>
                    </fieldset>}
                </div>
                <footer className="border-t border-border bg-cream p-4">
                    {error && <p role="alert" className="mb-2 text-sm text-tomato">{error}{" "}
                        <button className="font-bold underline" onClick={() => { setDraft(null); setData(null); setError(""); setAttempt(n => n + 1); }}>
                            {data ? "Discard edits and reload" : "Retry"}
                        </button></p>}
                    <div className="flex flex-wrap justify-end gap-2">
                        <button className={button} disabled={busy} onClick={close}>Cancel</button>
                        <button className="min-h-11 rounded-button bg-tomato px-4 text-sm font-bold text-white disabled:opacity-50"
                            disabled={!dirty || !valid || busy || !!error} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
                    </div>
                </footer>
            </div>
        </dialog>
    );
}
