"use client";

import { paiseToInput, rupeesToPaise } from "@/lib/currency";
import { outletProductApi } from "@/lib/outletProductApi";
import { ProductApiError } from "@/lib/productApi";
import type {
    OutletProductData, OutletProductSettings, SaleBlock, VariantOverride,
} from "@/types/outletProduct";
import { useAuth } from "@clerk/nextjs";
import { LoaderCircle, RotateCcw, Save, Store, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

type Props = {
    outletId: string;
    outletName?: string;
    productId: string;
    onClose: () => void;
    onSuccess: (data: OutletProductData) => void;
};

type Row = Omit<VariantOverride, "pricePaise"> & { price: string };
type Draft = { isAvailable: boolean; isOutOfStock: boolean; rows: Row[] };

const reasons: Record<SaleBlock, string> = {
    CATEGORY_INACTIVE: "Category inactive",
    PRODUCT_INACTIVE: "Product inactive",
    PRODUCT_UNAVAILABLE: "Product disabled at this outlet",
    PRODUCT_OUT_OF_STOCK: "Product out of stock",
    VARIANT_INACTIVE: "Variant inactive",
    VARIANT_UNAVAILABLE: "Variant disabled at this outlet",
    VARIANT_OUT_OF_STOCK: "Variant out of stock",
    NO_SELLABLE_VARIANTS: "No sizes available",
};

function makeDraft(data: OutletProductData, reset = false): Draft {
    const settings = reset ? undefined : data.settings;
    return {
        isAvailable: settings?.isAvailable ?? true,
        isOutOfStock: settings?.isOutOfStock ?? false,
        rows: data.effective.variants.map(({ variantId }) => {
            const row = settings?.variantOverrides.find(v => v.variantId === variantId);
            return {
                variantId,
                price: row?.pricePaise == null ? "" : paiseToInput(row.pricePaise),
                isAvailable: row?.isAvailable ?? true,
                isOutOfStock: row?.isOutOfStock ?? false,
            };
        }),
    };
}

// Blank inherits the base price. Zero is a deliberate override.
function parsePrice(text: string): number | null | undefined {
    const value = text.trim();
    if (!value) return null;
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return undefined;
    try {
        const amount = rupeesToPaise(value);
        if (typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0) {
            return amount;
        }
    } catch {
        return undefined;
    }
    return undefined;
}

function buildInput(settings: OutletProductSettings, draft: Draft): OutletProductSettings {
    const variantOverrides: VariantOverride[] = [];
    for (const row of draft.rows) {
        const pricePaise = parsePrice(row.price);
        if (pricePaise === undefined) throw new Error("Check the highlighted prices.");
        if (pricePaise === null && row.isAvailable && !row.isOutOfStock) continue;
        variantOverrides.push({
            variantId: row.variantId, pricePaise,
            isAvailable: row.isAvailable, isOutOfStock: row.isOutOfStock,
        });
    }
    return {
        productVersion: settings.productVersion,
        settingsVersion: settings.settingsVersion,
        isAvailable: draft.isAvailable,
        isOutOfStock: draft.isOutOfStock,
        variantOverrides,
    };
}

const secondary = "min-h-11 rounded-button border border-border bg-white px-4 text-sm font-bold hover:bg-cream disabled:opacity-50";
const money = (paise: number) => "₹" + paiseToInput(paise);

function Toggle({ label, checked, onChange }: {
    label: string;
    checked: boolean;
    onChange: (value: boolean) => void;
}) {
    return (
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-bold">
            {label}
            <input type="checkbox" role="switch" checked={checked}
                onChange={event => onChange(event.target.checked)}
                className="peer sr-only" />
            <span aria-hidden="true" className="flex h-6 w-11 shrink-0 items-center rounded-full bg-zinc-300 p-1 peer-checked:justify-end peer-checked:bg-basil peer-focus-visible:ring-2 peer-focus-visible:ring-tomato peer-focus-visible:ring-offset-2">
                <span className="size-4 rounded-full bg-white shadow-sm" />
            </span>
        </label>
    );
}

export default function OutletSettingsModal(props: Props) {
    const { userId, getToken } = useAuth();
    return <Editor key={JSON.stringify([userId, props.outletId, props.productId])}
        {...props} getToken={getToken} />;
}

function Editor({ outletId, outletName, productId, onClose, onSuccess, getToken }:
    Props & { getToken: () => Promise<string | null> }) {
    const title = useId();
    // Clerk can refresh the getter while an edit is in progress.
    const tokenGetter = useRef(getToken);
    useEffect(() => { tokenGetter.current = getToken; }, [getToken]);
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef<AbortController | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [data, setData] = useState<OutletProductData | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState("");
    const [conflict, setConflict] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const node = dialog.current!;
        const overflow = document.body.style.overflow;
        node.showModal();
        document.body.style.overflow = "hidden";
        return () => {
            pending.current?.abort();
            node.close();
            document.body.style.overflow = overflow;
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        outletProductApi(outletId, () => tokenGetter.current()).getSettings(productId, signal)
            .then(({ data: loaded }) => {
                if (signal.aborted) return;
                const initial = makeDraft(loaded);
                setData(loaded);
                setDraft(initial);
            })
            .catch(e => {
                if (!signal.aborted) setError(e instanceof Error ? e.message : "Could not load settings.");
            });
        return () => controller.abort();
    }, [outletId, productId, attempt]);

    const dirty = !!data && !!draft && JSON.stringify(draft) !== JSON.stringify(makeDraft(data));
    const invalid = draft?.rows.some(row => parsePrice(row.price) === undefined);
    const canDiscard = () => !pending.current && (!dirty || window.confirm("Discard unsaved outlet changes?"));

    function close() {
        if (canDiscard()) onClose();
    }

    function reload() {
        if (!canDiscard()) return;
        setError("");
        setConflict(false);
        setData(null);
        setDraft(null);
        setAttempt(n => n + 1);
    }

    function patchRow(id: string, patch: Partial<Omit<Row, "variantId">>) {
        setDraft(old => old && ({
            ...old,
            rows: old.rows.map(row => row.variantId === id ? { ...row, ...patch } : row),
        }));
    }

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!data || !draft || !dirty || invalid || conflict || pending.current) return;
        const controller = new AbortController();
        pending.current = controller;
        setSaving(true);
        setError("");
        let saved: OutletProductData;
        try {
            const input = buildInput(data.settings, draft);
            const response = await outletProductApi(outletId, getToken)
                .updateSettings(productId, input, controller.signal);
            saved = response.data;
        } catch (e) {
            if (controller.signal.aborted) return;
            setConflict(e instanceof ProductApiError && e.status === 409);
            setError(e instanceof Error ? e.message : "Could not save outlet settings.");
            return;
        } finally {
            pending.current = null;
            if (!controller.signal.aborted) setSaving(false);
        }
        if (controller.signal.aborted) return;
        setData(saved);
        setDraft(makeDraft(saved));
        onSuccess(saved);
    }

    return (
        <dialog ref={dialog} aria-labelledby={title}
            onCancel={e => { e.preventDefault(); close(); }}
            className="m-auto max-h-none w-[calc(100%-1.5rem)] max-w-2xl rounded-card bg-white p-0 font-nunito text-charcoal shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm">
            <form onSubmit={save} className="flex max-h-[88dvh] flex-col">
                <header className="flex items-start justify-between gap-3 border-b border-border p-5">
                    <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-bold text-tomato">
                            <Store size={17} />
                            <span className="truncate">{outletName || "Outlet " + outletId}</span>
                        </p>
                        <h2 id={title} className="mt-1 font-anton text-2xl">Outlet Settings</h2>
                        <p className="wrap-break-word font-outfit text-lg font-bold">{data?.effective.name}</p>
                    </div>
                    <button type="button" disabled={saving} aria-label="Close outlet settings"
                        className="rounded-button bg-cream p-3" onClick={close}><X size={20} /></button>
                </header>

                <div className="min-h-0 overflow-y-auto overscroll-contain">
                    {!data && !error && (
                        <p role="status" className="flex items-center justify-center gap-2 p-10">
                            <LoaderCircle className="animate-spin text-tomato" /> Loading settings…
                        </p>
                    )}

                    {data && draft && (
                        <fieldset disabled={saving || conflict} className="min-w-0 space-y-4 p-4 sm:p-6">
                            <div className="rounded-card border border-border bg-cream p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="font-outfit text-lg font-bold">Product availability</h3>
                                    <span className="text-xs font-bold">
                                        Saved · {data.effective.reason ? reasons[data.effective.reason] : "Available"}
                                    </span>
                                </div>
                                <div className="grid gap-x-8 sm:grid-cols-2">
                                    <Toggle label="Enabled" checked={draft.isAvailable}
                                        onChange={isAvailable => setDraft({ ...draft, isAvailable })} />
                                    <Toggle label="Out of stock" checked={draft.isOutOfStock}
                                        onChange={isOutOfStock => setDraft({ ...draft, isOutOfStock })} />
                                </div>
                                <p className="text-sm text-muted">
                                    {!draft.isAvailable || draft.isOutOfStock
                                        ? "All sizes will be blocked here. Their individual settings will be kept."
                                        : "Only this outlet changes. Inactive categories and products stay blocked."}
                                </p>
                            </div>
                            <div>
                                <h3 className="font-outfit text-lg font-bold">Variant prices & stock</h3>
                                <p className="text-sm text-muted">Leave a price blank to use the central price.</p>
                            </div>
                            {data.effective.variants.map((variant, index) => {
                                const row = draft.rows[index];
                                if (!row) return null;
                                const price = parsePrice(row.price);
                                const change = (patch: Partial<Omit<Row, "variantId">>) =>
                                    patchRow(variant.variantId, patch);
                                return (
                                    <fieldset key={variant.variantId}
                                        className="min-w-0 rounded-card border border-border px-4 pb-2">
                                        <legend className="max-w-full wrap-break-word px-1 font-outfit font-bold">
                                            {variant.name}
                                        </legend>
                                        <p className="mb-3 text-xs font-semibold text-muted">
                                            Saved · {variant.reason ? reasons[variant.reason] : "Available"}
                                            {" · "}{money(variant.pricePaise)}
                                        </p>
                                        <div className="grid grid-cols-2 items-center gap-3 sm:grid-cols-3">
                                            <div className="text-sm text-muted">Central price
                                                <p className="font-bold text-charcoal">{money(variant.basePricePaise)}</p>
                                            </div>
                                            <label className="text-sm font-bold">Outlet price (₹)
                                                <input type="text" inputMode="decimal" value={row.price}
                                                    placeholder="Default" aria-invalid={price === undefined}
                                                    onChange={e => change({ price: e.target.value })}
                                                    className="mt-1 w-full rounded-button border border-border bg-cream px-3 py-2 outline-none focus:ring-2 focus:ring-tomato aria-invalid:border-tomato" />
                                            </label>
                                            <div className="col-span-2 text-sm text-muted sm:col-span-1">
                                                Price after save
                                                <p className="wrap-break-word font-outfit text-lg font-bold text-tomato">
                                                    {price === undefined ? "—" : money(price ?? variant.basePricePaise)}
                                                </p>
                                            </div>
                                        </div>
                                        {price === undefined && <p role="alert" className="text-sm text-tomato">
                                            Enter a non-negative price with up to two decimal places.
                                        </p>}
                                        <div className="mt-2 grid gap-x-8 border-t border-border sm:grid-cols-2">
                                            <Toggle label="Enabled" checked={row.isAvailable}
                                                onChange={isAvailable => change({ isAvailable })} />
                                            <Toggle label="Out of stock" checked={row.isOutOfStock}
                                                onChange={isOutOfStock => change({ isOutOfStock })} />
                                        </div>
                                    </fieldset>
                                );
                            })}
                            <button type="button" className="flex min-h-11 items-center gap-2 text-sm font-bold text-tomato"
                                onClick={() => {
                                    if (window.confirm("Clear local prices and restore availability for all sizes? Choose Save changes to apply.")) {
                                        setDraft(makeDraft(data, true));
                                        setError("");
                                    }
                                }}>
                                <RotateCcw size={16} /> Reset to defaults
                            </button>
                        </fieldset>
                    )}
                </div>

                {error && <div className="border-t border-border bg-tomato-light px-5 py-3 text-sm">
                    <p role="alert">{error}</p>
                    {(!data || conflict) && <button type="button" onClick={reload}
                        className="mt-2 font-bold underline">{conflict ? "Reload latest settings" : "Try again"}</button>}
                </div>}

                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-cream p-4">
                    {dirty && <span className="mr-auto text-xs font-bold text-muted">Unsaved changes</span>}
                    <button type="button" className={secondary} disabled={saving} onClick={close}>Cancel</button>
                    <button type="submit" disabled={!dirty || invalid || saving || conflict}
                        className="flex min-h-11 items-center gap-2 rounded-button bg-tomato px-4 text-sm font-bold text-white hover:bg-tomato-dark disabled:opacity-50">
                        {saving ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />}
                        {saving ? "Saving…" : "Save changes"}
                    </button>
                </footer>
            </form>
        </dialog>
    );
}
