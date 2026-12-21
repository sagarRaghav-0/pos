"use client";

import { addonApi } from "@/lib/addonApi";
import { paiseToInput, rupeesToPaise } from "@/lib/currency";
import type { AddonAssignmentProduct, AddonAssignmentsResponse, AddonFoodType, AddonGroup, AddonOptionBlockReason, EffectiveOutletAddon } from "@/types/addon";
import { useAuth } from "@clerk/nextjs";
import { Package, Pencil, Plus, Power, RefreshCw, Search, Store, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import AddonOutletDialog from "./AddonOutletDialog";

type Editor = { kind: "create" } | { kind: "edit" | "status"; group: AddonGroup };
type Row = { limit: string; id?: string; name: string; price: string; foodType: AddonFoodType; isActive: boolean };
const blank = (): Row => ({ limit: "", name: "", price: "", foodType: "VEG", isActive: true });
const field = "block w-full min-w-0 rounded-xl border border-border bg-cream px-3 py-2.5 text-base text-charcoal focus:outline-tomato";
const button = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-button border border-border bg-white px-4 text-sm font-bold hover:bg-cream disabled:opacity-50";
const primary = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-button bg-tomato px-4 text-sm font-bold text-white hover:bg-tomato-dark disabled:opacity-50";
const message = (error: unknown) => error instanceof Error ? error.message : "Could not complete the request.";

function parseOptions(rows: Row[]) {
    const names = new Set<string>();
    return rows.map((row, i) => {
        const name = row.name.trim();
        const key = name.toLowerCase().replace(/\s+/g, " ");
        if (!name || names.has(key)) throw Error("Give each option a unique name.");
        names.add(key);
        const value = row.price.trim();
        if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw Error("Check the price for option " + (i + 1) + ".");
        const pricePaise = value === "0" ? 0 : rupeesToPaise(value);
        if (typeof pricePaise !== "number" || !Number.isSafeInteger(pricePaise) || pricePaise < 0) {
            throw Error("Invalid price for " + name + ".");
        }
        const raw = (row.limit ?? "").trim();
        const maxQuantity = raw ? Number(raw) : null;
        if (maxQuantity !== null && (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(maxQuantity) || maxQuantity < 1)) {
            throw Error("Enter a whole number of 1 or more for " + name + " or leave its limit blank.");
        }
        return { name, foodType: row.foodType, isActive: row.isActive, pricePaise, maxQuantity };
    });
}

function GroupDialog({ editor, outletId, close, saved }: {
    editor: Editor; outletId: string; close: () => void; saved: (text: string) => void;
}) {
    const { getToken } = useAuth();
    const group = editor.kind === "create" ? undefined : editor.group;
    const status = editor.kind === "status";
    const dialog = useRef<HTMLDialogElement>(null);
    const [rows, setRows] = useState<Row[]>(() => group?.options.map(o => ({
        id: o._id, name: o.name, limit: String(o.maxQuantity ?? ""), foodType: o.foodType, price: paiseToInput(o.pricePaise), isActive: o.isActive,
    })) ?? [blank()]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const verb = status ? (group?.isActive ? "Deactivate" : "Activate") : group ? "Edit" : "Create";
    useEffect(() => {
        const node = dialog.current;
        node?.showModal();
        return () => node?.close();
    }, []);
    function change(index: number, patch: Partial<Row>) {
        setRows(old => old.map((row, i) => i === index ? { ...row, ...patch } : row));
    }
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        setError("");
        setBusy(true);
        try {
            const api = addonApi(outletId, getToken);
            if (status && group) {
                const action = group.isActive ? api.deactivateAddonGroup : api.activateAddonGroup;
                await action(group._id, { __v: group.__v });
            } else {
                const form = new FormData(event.currentTarget);
                const name = String(form.get("name") ?? "").trim();
                const minSelections = Number(form.get("min"));
                const maxSelections = Number(form.get("max"));
                if (!name) throw Error("Enter a group name.");
                if (!Number.isSafeInteger(minSelections) || !Number.isSafeInteger(maxSelections) ||
                    minSelections < 0 || maxSelections < 1 || minSelections > maxSelections || maxSelections > rows.length) {
                    throw Error("Check the selection limits. Maximum cannot exceed the option count.");
                }
                if ((group?.isActive ?? true) && rows.filter(r => r.isActive).length < minSelections) {
                    throw Error("Enable enough options to meet the minimum.");
                }
                const values = { name, minSelections, maxSelections };
                const options = parseOptions(rows);
                if (group) {
                    await api.updateAddonGroup(group._id, {
                        ...values, __v: group.__v,
                        options: options.map((o, i) => {
                            const id = rows[i]?.id;
                            return id ? { ...o, _id: id } : o;
                        }),
                    });
                } else {
                    await api.createAddonGroup({ ...values, options });
                }
            }
            saved("Group saved across all outlets.");
        } catch (err) {
            setError(message(err));
            setBusy(false);
        }
    }
    return (
        <dialog ref={dialog} aria-labelledby="addon-heading" onCancel={e => { e.preventDefault(); if (!busy) close(); }}
            className="m-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-card bg-white text-charcoal shadow-xl backdrop:bg-black/50">
            <form onSubmit={submit} className="flex max-h-[88dvh] flex-col">
                <header className="flex items-center justify-between gap-2 border-b border-border p-4">
                    <div><p className="text-xs font-bold uppercase tracking-wider text-tomato">All outlets</p>
                        <h2 id="addon-heading" className="font-anton text-2xl">{verb} add-on group</h2></div>
                    <button type="button" aria-label="Close" disabled={busy} onClick={close} className={button}><X size={18} /></button>
                </header>
                <div className="min-h-0 overflow-y-auto p-4">
                    {status ? <p className="wrap-break-word">{verb} <strong>{group?.name}</strong> for all outlets?
                        {group?.isActive && group.minSelections > 0 && " Products that require this group may become unavailable."}</p> :
                        <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm font-semibold">
                            <label className="block">Group name<input name="name" required maxLength={100} defaultValue={group?.name} className={field} /></label>
                            <div className="grid grid-cols-2 gap-3">
                                <label>Minimum<input className={field} type="number" name="min" required min={0} defaultValue={group?.minSelections ?? 0} /></label>
                                <label>Maximum<input className={field} type="number" name="max" required min={1} defaultValue={group?.maxSelections ?? 1} /></label>
                            </div>
                            <p className="font-normal text-muted">Minimum and maximum count distinct options. Each portion limit applies per item across all outlets. Leave it blank for unlimited portions. Set minimum to 0 for optional groups. Use ₹0 for free options. Disable saved options to retain their outlet settings.</p>
                            {rows.map((row, i) => (
                                <fieldset key={row.id ?? i} className="grid min-w-0 grid-cols-2 gap-3 rounded-xl border border-border p-3 sm:grid-cols-4">
                                    <legend className="px-1">Option {i + 1}</legend>
                                    <label className="col-span-2">Name<input className={field} required maxLength={80} value={row.name} onChange={e => change(i, { name: e.target.value })} /></label>
                                    <label>Price (₹)<input className={field} inputMode="decimal" required value={row.price} onChange={e => change(i, { price: e.target.value })} /></label>
                                    <label>Food type<select className={field} value={row.foodType} onChange={e => change(i, { foodType: e.target.value as AddonFoodType })}>
                                        <option value="VEG">Veg</option><option value="NON_VEG">Non-veg</option><option value="EGG">Egg</option>
                                    </select></label>
                                    <label className="col-span-full">Max portions per item
                                        <input className={field} inputMode="numeric" placeholder="Unlimited"
                                            aria-label={"Max portions per item for " + (row.name || "option " + (i + 1))}
                                            value={row.limit} onChange={e => change(i, { limit: e.target.value })} />
                                    </label>
                                    <div className="col-span-full flex items-center justify-between">
                                        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-tomato" checked={row.isActive} onChange={e => change(i, { isActive: e.target.checked })} />Active</label>
                                        {!row.id && rows.length > 1 && <button type="button" className="min-h-11 text-tomato" onClick={() => setRows(old => old.filter((_, j) => i !== j))}>Remove</button>}
                                    </div>
                                </fieldset>
                            ))}
                            <button type="button" className={button} onClick={() => setRows(old => [...old, blank()])}><Plus size={16} />Add option</button>
                        </fieldset>}
                </div>
                <footer className="border-t border-border bg-cream p-4">
                    {error && <p role="alert" className="mb-2 text-sm text-tomato">{error}</p>}
                    <div className="flex justify-end gap-2">
                        <button type="button" disabled={busy} className={button} onClick={close}>Cancel</button>
                        <button type="submit" disabled={busy} className={primary}>{busy ? "Saving…" : status ? verb : "Save group"}</button>
                    </div>
                </footer>
            </form>
        </dialog>
    );
}

type AssignmentProps = {
    outletId: string;
    groupId: string;
    close: () => void;
    saved: (text: string) => void;
};

function AssignmentDialog({ outletId, groupId, close, saved }: AssignmentProps) {
    const { getToken } = useAuth();
    const tokenGetter = useRef(getToken);
    const dialog = useRef<HTMLDialogElement>(null);
    const [data, setData] = useState<AddonAssignmentsResponse["data"] | null>(null);
    const [changes, setChanges] = useState<Map<string, boolean>>(() => new Map());
    const [query, setQuery] = useState("");
    const [selectedOnly, setSelectedOnly] = useState(false);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);
    const [busy, setBusy] = useState(false);
    const saving = useRef(false);

    useEffect(() => { tokenGetter.current = getToken; }, [getToken]);
    useEffect(() => {
        const node = dialog.current;
        node?.showModal();
        return () => node?.close();
    }, []);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        addonApi(outletId, () => tokenGetter.current()).getGroupProducts(groupId, signal)
            .then(response => {
                if (signal.aborted) return;
                if (response.data.group._id !== groupId) throw Error("Unexpected group. Reload products.");
                setData(response.data);
            })
            .catch(err => { if (!signal.aborted) setError(message(err)); });
        return () => controller.abort();
    }, [outletId, groupId, reload]);

    const products = data?.products ?? [];
    const selected = (row: AddonAssignmentProduct) => changes.get(row._id) ?? row.assigned;
    const count = products.filter(selected).length;
    const search = query.trim().toLowerCase();
    const visible = products.filter(row => (!selectedOnly || selected(row)) &&
        row.name.toLowerCase().includes(search));
    const duplicates = new Set<string>();
    const seen = new Set<string>();
    for (const row of products) {
        if (seen.has(row.name)) duplicates.add(row.name);
        seen.add(row.name);
    }

    function toggle(row: AddonAssignmentProduct, checked: boolean) {
        setChanges(old => {
            const next = new Map(old);
            if (checked === row.assigned) next.delete(row._id);
            else next.set(row._id, checked);
            return next;
        });
    }
    function retry() {
        setError("");
        setData(null);
        setChanges(new Map());
        setSelectedOnly(false);
        setReload(n => n + 1);
    }
    async function save() {
        if (!data || !changes.size || saving.current || error) return;
        saving.current = true;
        setBusy(true);
        try {
            const edits = products.filter(row => changes.has(row._id)).map(row => ({
                productId: row._id, __v: row.__v, assigned: selected(row),
            }));
            const result = await addonApi(outletId, getToken).updateGroupProducts(groupId, {
                groupVersion: data.group.__v, products: edits,
            });
            if (result.data.groupId !== groupId || result.data.changed.length !== edits.length ||
                !edits.every(edit => result.data.changed.includes(edit.productId))) {
                throw Error("Could not confirm all changes. Reload products to check.");
            }
            saved(data.group.name + " · " + edits.length + (edits.length === 1 ? " product updated" : " products updated") + " across all outlets.");
        } catch (err) {
            setError(message(err));
            saving.current = false;
            setBusy(false);
        }
    }

    return (
        <dialog ref={dialog} aria-labelledby="assignment-title"
            onCancel={e => { e.preventDefault(); if (!saving.current) close(); }}
            className="m-auto w-[calc(100%-1.5rem)] max-w-xl rounded-card bg-white text-charcoal shadow-xl backdrop:bg-black/50">
            <div className="flex max-h-[90dvh] flex-col">
                <header className="flex items-start justify-between gap-3 border-b border-border p-4 sm:p-5">
                    <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-tomato">All outlets</p>
                        <h2 id="assignment-title" className="font-anton text-2xl">Assign products</h2>
                        {data && <p className="wrap-break-word font-outfit font-bold">{data.group.name}</p>}
                    </div>
                    <button className={button} type="button" aria-label="Close" disabled={busy} onClick={close}><X size={18} /></button>
                </header>
                <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
                    {!data && !error && <p role="status">Loading products…</p>}
                    {data && <>
                        <p className="mb-3 text-sm text-muted">Check products to add this group. Uncheck to remove it. Product prices and category status stay the same.</p>
                        {!data.group.isActive && <p className="mb-3 rounded-xl bg-cream p-3 text-sm">This group is inactive. You can remove existing links. Activate the group to add more.</p>}
                        <input className={field} type="search" aria-label="Search products" placeholder="Search products…" value={query} onChange={e => setQuery(e.target.value)} />
                        <div className="my-2 flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                            <span aria-live="polite">{count} of {products.length} selected</span>
                            <button type="button" aria-pressed={selectedOnly} className="min-h-11 cursor-pointer text-tomato"
                                onClick={() => setSelectedOnly(old => !old)}>{selectedOnly ? "Show all" : "Show selected"}</button>
                        </div>
                        {!visible.length && <p className="py-4 text-muted">{products.length ? "No matching products." : "Create a product first."}</p>}
                        <div className="space-y-2">
                            {visible.map(row => {
                                const checked = selected(row);
                                const disabled = busy || Boolean(error) || (!data.group.isActive && !row.assigned);
                                return (
                                    <label key={row._id} className={"flex min-h-14 items-center gap-3 rounded-xl border p-3 " +
                                        (checked ? "border-tomato bg-cream " : "border-border ") +
                                        (disabled ? "opacity-60" : "cursor-pointer")}>
                                        <input type="checkbox" className="size-5 shrink-0 accent-tomato" checked={checked}
                                            disabled={disabled} onChange={e => toggle(row, e.target.checked)} />
                                        <span className="min-w-0 grow wrap-break-word font-outfit font-semibold">{row.name}
                                            {duplicates.has(row.name) && <small className="block text-muted">Product ID · {row._id}</small>}
                                            {!row.isActive && <small className="block text-muted">Product inactive</small>}
                                        </span>
                                        {changes.has(row._id) && <span className="text-xs font-bold text-tomato">{checked ? "Adding" : "Removing"}</span>}
                                    </label>
                                );
                            })}
                        </div>
                    </>}
                </div>
                <footer className="border-t border-border bg-cream p-4">
                    {error && <div role="alert" className="mb-2 text-sm text-tomato">{error}{" "}
                        <button type="button" className="font-bold underline" onClick={retry}>{data ? "Discard edits and reload" : "Retry"}</button></div>}
                    <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" className={button} onClick={close} disabled={busy}>Cancel</button>
                        <button type="button" className={primary} disabled={busy || !changes.size || !!error} onClick={save}>
                            {busy ? "Saving…" : changes.size ? "Save changes (" + changes.size + ")" : "Save changes"}
                        </button>
                    </div>
                </footer>
            </div>
        </dialog>
    );
}

const reasons: Record<AddonOptionBlockReason, string> = {
    GROUP_INACTIVE: "Group inactive",
    GROUP_UNAVAILABLE: "Group disabled",
    GROUP_OUT_OF_STOCK: "Group out of stock",
    MINIMUM_UNMET: "Too few options for the minimum",
    NO_AVAILABLE_OPTIONS: "No available options",
    OPTION_INACTIVE: "Inactive",
    OPTION_UNAVAILABLE: "Disabled here",
    OPTION_OUT_OF_STOCK: "Out of stock",
};
const priceLabel = (value: number) => value === 0 ? "Free" : "₹" + paiseToInput(value);

function CardDetails({ group, outletId, outletName, refresh }: {
    group: AddonGroup; outletId: string; outletName: string; refresh: () => void;
}) {
    const { getToken } = useAuth();
    const token = useRef(getToken);
    const root = useRef<HTMLDivElement>(null);
    const [local, setLocal] = useState<EffectiveOutletAddon | null>(null);
    const [count, setCount] = useState<number | null>(null);
    const [stockError, setStockError] = useState("");
    const [countError, setCountError] = useState("");
    useEffect(() => { token.current = getToken; }, [getToken]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const api = addonApi(outletId, () => token.current());
        let started = false;
        function load() {
            if (started || signal.aborted) return;
            started = true;
            api.getOutletAddonSettings(group._id, signal).then(({ data }) => {
                if (signal.aborted) return;
                const details = data.effective;
                if (details.outletId !== outletId || details.businessId !== group.businessId ||
                    details.addonGroupId !== group._id || data.settings.groupVersion !== group.__v ||
                    details.options.length !== group.options.length) throw Error("Refresh to reload this group.");
                const index = new Map(details.options.map(o => [o.optionId, o] as const));
                for (const option of group.options) {
                    const row = index.get(option._id);
                    if (!row || row.basePricePaise !== option.pricePaise || !Number.isSafeInteger(row.pricePaise) ||
                        row.pricePaise < 0 || typeof row.canSelect !== "boolean") throw Error("Check the outlet price data.");
                }
                setLocal(details);
            }).catch(err => { if (!signal.aborted) setStockError(message(err)); });
            api.getGroupProducts(group._id, signal).then(({ data }) => {
                if (signal.aborted) return;
                if (data.group._id !== group._id || data.group.__v !== group.__v ||
                    data.products.some(p => typeof p.assigned !== "boolean")) throw Error("Refresh to reload assignments.");
                setCount(data.products.filter(p => p.assigned).length);
            }).catch(err => { if (!signal.aborted) setCountError(message(err)); });
        }
        const node = root.current;
        if (!node || typeof IntersectionObserver === "undefined") {
            load();
            return () => controller.abort();
        }
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                observer.disconnect();
                load();
            }
        }, { rootMargin: "280px" });
        observer.observe(node);
        return () => { observer.disconnect(); controller.abort(); };
    }, [outletId, group]);

    const byId = new Map(local?.options.map(o => [o.optionId, o] as const));
    const custom = local?.options.some(o => o.overridePricePaise != null);
    return <div ref={root} className="mb-4 min-w-0">
        <div className="space-y-2 rounded-xl bg-cream p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-bold">
                    <Store size={16} className="shrink-0 text-tomato" />
                    <span className="wrap-anywhere">{outletName || outletId}</span>
                </span>
                {local && <span className={"rounded-full px-2 py-1 text-xs font-bold " +
                    (custom ? "bg-amber-100 text-amber-900" : "bg-white text-charcoal")}>
                    {custom ? "Custom pricing" : "Central pricing"}
                </span>}
            </div>
            {local ? <p className={local.canSelect ? "font-bold text-green-800" : "font-bold text-tomato"}>
                {local.canSelect ? local.availableCount + " of " + group.options.length + " options available" :
                    local.reason ? reasons[local.reason] : "Unavailable"}
                {local.blocksProduct && " · Blocks assigned products"}
            </p> : !stockError && <p role="status">Loading outlet settings…</p>}
            {count !== null ? <p className="text-xs font-semibold">Assigned to {count} {count === 1 ? "product" : "products"} across all outlets</p> :
                !countError && <p className="text-xs text-muted">Loading assignments…</p>}
            {(stockError || countError) && <div role="alert" className="wrap-break-word text-xs text-tomato">
                {stockError && <p>Outlet settings unavailable. {stockError}</p>}
                {countError && <p>Assignment count unavailable. {countError}</p>}
                <button type="button" onClick={refresh} className="min-h-11 font-bold underline">Refresh groups</button>
            </div>}
        </div>
        <table className="mt-3 w-full table-fixed text-left text-sm tabular-nums wrap-anywhere">
            <caption className="sr-only">{group.name} prices at {outletName}</caption>
            <thead className="text-xs text-muted"><tr>
                <th scope="col" className="w-[46%] py-2">Option</th>
                <th scope="col" className="text-right">Central</th>
                <th scope="col" className="text-right">Outlet</th>
            </tr></thead>
            <tbody>{group.options.map(o => {
                const row = byId.get(o._id);
                return <tr key={o._id} className="border-t border-border">
                    <th scope="row" className="py-2 pr-1 font-semibold">{o.name}
                        <span className="block text-xs font-normal text-muted">{o.foodType.replace("_", "-")}</span>
                        {o.maxQuantity != null && <span className="block text-xs text-muted">Max {o.maxQuantity} per item</span>}
                        {row ? <span className={"block text-xs " + (row.canSelect ? "text-green-800" : "text-tomato")}>
                            {row.canSelect ? "Available" : row.reason ? reasons[row.reason] : "Unavailable"}
                        </span> : !o.isActive && <span className="block text-xs text-muted">Inactive</span>}
                    </th>
                    <td className="pl-1 text-right text-muted">{priceLabel(o.pricePaise)}</td>
                    <td className="pl-1 text-right font-outfit font-bold text-tomato">
                        {row ? priceLabel(row.pricePaise) : "—"}
                        {row?.overridePricePaise != null && <span className="block text-xs font-semibold text-amber-800">Custom</span>}
                    </td>
                </tr>;
            })}</tbody>
        </table>
    </div>;
}

export default function AddonList({ outletId, outletName }: { outletId: string; outletName: string }) {
    const [revisions, setRevisions] = useState<Record<string, number>>({});
    function updated(groupId: string, text: string) {
        setNotice(text);
        setRevisions(old => ({ ...old, [groupId]: (old[groupId] ?? 0) + 1 }));
    }
    const [localGroup, setLocalGroup] = useState<string | null>(null);
    const { getToken } = useAuth();
    const [assignment, setAssignment] = useState<string | null>(null);
    const [editor, setEditor] = useState<Editor | null>(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("All");
    const [notice, setNotice] = useState("");
    const [reload, setReload] = useState(0);
    const [result, setResult] = useState<{ groups: AddonGroup[]; error: string } | null>(null);
    function refresh(text = "") {
        setNotice(text);
        setResult(null);
        setReload(n => n + 1);
    }
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        addonApi(outletId, getToken).getAddonGroups({ includeInactive: true, signal })
            .then(response => { if (!signal.aborted) setResult({ groups: response.data, error: "" }); })
            .catch(err => { if (!signal.aborted) setResult({ groups: [], error: message(err) }); });
        return () => controller.abort();
    }, [getToken, outletId, reload]);

    const query = search.trim().toLowerCase();
    const groups = result?.groups ?? [];
    const visible = groups.filter(g =>
        (filter === "All" || g.isActive === (filter === "Active")) &&
        [g.name, ...g.options.map(o => o.name)].some(text => text.toLowerCase().includes(query))
    );

    return (
        <section aria-label="Add-on groups" className="space-y-5 text-charcoal">
            <div className="space-y-4 rounded-card border border-border bg-white p-4 shadow-card sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="font-anton text-2xl">Add-on groups</h2>
                        <p className="text-sm text-muted">Groups and assignments are shared. Outlet prices and stock apply to the selected branch.</p></div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={!result} className={button} onClick={() => refresh()}><RefreshCw size={16} />Refresh</button>
                        <button type="button" className={primary} onClick={() => setEditor({ kind: "create" })}><Plus size={18} />Add group</button>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="relative min-w-0 grow basis-64"><Search size={18} className="absolute left-3 top-3.5 text-muted" />
                        <input type="search" aria-label="Search groups or options" placeholder="Search groups or options…" value={search} onChange={e => setSearch(e.target.value)} className={field + " pl-10"} /></label>
                    <div className="flex flex-wrap gap-1">
                        {["All", "Active", "Inactive"].map(label => <button type="button" key={label} aria-pressed={filter === label}
                            className={"min-h-11 cursor-pointer rounded-xl px-3 text-sm font-bold " + (filter === label ? "bg-charcoal text-white" : "bg-cream text-muted")}
                            onClick={() => setFilter(label)}>{label}</button>)}
                    </div>
                </div>
            </div>
            {notice && <p role="status" className="text-sm font-semibold">{notice}</p>}
            {!result ? <p role="status">Loading add-on groups…</p> : result.error ?
                <p role="alert" className="text-tomato">{result.error} <button type="button" className="underline" onClick={() => refresh()}>Retry</button></p> :
                !visible.length ? <p className="rounded-card bg-white p-6 text-center">{groups.length ? "No groups match your filters." : "Create your first group to offer toppings or extras."}</p> :
                    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                        {visible.map(group => (
                            <article key={group._id} className="flex min-w-0 flex-col rounded-card border border-border bg-white p-5 shadow-card">
                                <div className="flex items-start justify-between gap-2">
                                    <h3 className="min-w-0 wrap-break-word font-outfit text-xl font-bold">{group.name}</h3>
                                    <span className={"rounded-full px-3 py-1 text-xs font-bold " + (group.isActive ? "bg-green-50 text-green-800" : "bg-stone-100 text-stone-600")}>{group.isActive ? "Centrally active" : "Centrally inactive"}</span>
                                </div>
                                <p className="mb-3 text-sm text-muted">{group.minSelections === 0 ? "Optional · Up to " + group.maxSelections :
                                    group.minSelections === group.maxSelections ? "Choose exactly " + group.minSelections :
                                        "Choose " + group.minSelections + "–" + group.maxSelections} · {group.options.length} {group.options.length === 1 ? "option" : "options"}</p>
                                <CardDetails key={outletId + ":" + group._id + ":" + group.__v + ":" + (revisions[group._id] ?? 0)}
                                    group={group} outletId={outletId} outletName={outletName} refresh={() => refresh()} />
                                <button type="button" className={button + " mt-auto mb-2 w-full"} aria-haspopup="dialog"
                                    aria-label={"Assign products to " + group.name} onClick={() => { setNotice(""); setAssignment(group._id); }}>
                                    <Package size={17} />Assign products
                                </button>
                                <button type="button" className={button + " mb-2 w-full"} aria-haspopup="dialog"
                                    aria-label={"Outlet settings for " + group.name} onClick={() => { setNotice(""); setLocalGroup(group._id); }}>
                                    <Store size={17} />Outlet settings
                                </button>
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" className={button + " grow"} onClick={() => setEditor({ kind: "edit", group })}><Pencil size={16} />Edit</button>
                                    <button type="button" className={button} onClick={() => setEditor({ kind: "status", group })}><Power size={16} />{group.isActive ? "Deactivate" : "Activate"}</button>
                                </div>
                            </article>
                        ))}
                    </div>}
            {localGroup && <AddonOutletDialog key={outletId + localGroup} outletId={outletId} outletName={outletName}
                groupId={localGroup} close={() => setLocalGroup(null)}
                saved={text => { setLocalGroup(null); updated(localGroup, text); }} />}
            {assignment && <AssignmentDialog key={outletId + assignment} outletId={outletId} groupId={assignment}
                close={() => setAssignment(null)} saved={text => { setAssignment(null); updated(assignment, text); }} />}
            {editor && <GroupDialog editor={editor} outletId={outletId} close={() => setEditor(null)}
                saved={text => { setEditor(null); setSearch(""); setFilter("All"); refresh(text); }} />}
        </section>
    );
}
