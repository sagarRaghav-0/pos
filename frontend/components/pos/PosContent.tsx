"use client";
import {Coupon} from "../dashboard/Offers";
import Customers,{type Member} from "./Customers";
import PrintSettings from "./PrintSettings";
import PaymentDemo from "./PaymentDemo";
import Tables from "./Tables";
import Register from "./Register";
import HeldOrders,{type Claim,type HoldDraft} from "./HeldOrders";
import OrderHistory from "./OrderHistory";
import Payments from "./Payments";
import { OrderAction } from "./OrderAction";

import { RuleEditor, requestRules, type RuleData } from "./RuleEditor";
import { discountAllowed } from "./billingRules";
import { useAuth } from "@clerk/nextjs";
import { Coffee, Minus, Pencil, Pizza, Plus, Search, ShoppingBag, Store, Trash2, Utensils, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { addLine, changePortion, editLine, loadMenu, makeLine, money, total, type Choices, type Line, type Menu, type Product } from "./menu";
import s from "./PosContent.module.css";

type Props = { outletId: string; outletName: string };

function Picture({ product }: { product: Product }) {
    const [failed, setFailed] = useState(false);
    const Icon = /pizza/i.test(product.name) ? Pizza : /coffee|tea|shake/i.test(product.name) ? Coffee : Utensils;
    const url = product.imageUrl;
    return <div className={s.photo}>
        {!failed && url && /^(https?:\/\/|\/(?!\/))/i.test(url)
            ? <Image src={url} alt="" fill unoptimized sizes="260px" style={{ objectFit: "cover" }} onError={() => setFailed(true)} />
            : <Icon size={52} strokeWidth={1.4} aria-hidden />}
        <span data-food={product.foodType}>{product.foodType.replace("_", "-")}</span>
    </div>;
}

type Selection = { product: Product; original?: Line };
function Options({ product, original, close, add }: Selection & {
    close: () => void; add: (line: Line, single: boolean) => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const [size, setSize] = useState(original?.variantId ?? (product.variants.length === 1 ? product.variants[0]?.variantId ?? "" : ""));
    const [picks, setPicks] = useState<Choices>(original?.choices ?? {});
    const [single, setSingle] = useState(false);
    const [quantity, setQuantity] = useState(original?.quantity ?? 1);
    const units = single ? 1 : quantity;
    const line = makeLine(product, size, picks);
    useEffect(() => {
        const dialog = ref.current;
        dialog?.showModal();
        return () => dialog?.close();
    }, []);
    return <dialog ref={ref} className={s.dialog} aria-labelledby="pos-product" onCancel={close}>
        <div className={s.sheet}>
            <header className={s.row}><h2 id="pos-product" className="font-anton text-2xl">{original && "Edit · "}{product.name}</h2>
                <button type="button" onClick={close} aria-label="Close" className={s.icon}><X size={20} /></button></header>
            <div className={s.scroll}>
                {original && original.quantity > 1 && <fieldset>
                    <legend>Apply changes to</legend>
                    <label><input type="radio" name="scope" checked={!single} onChange={() => setSingle(false)} />
                        Entire row ({original.quantity} items)</label>
                    <label><input type="radio" name="scope" checked={single} onChange={() => setSingle(true)} />
                        One item only</label>
                </fieldset>}
                <fieldset><legend>Choose a size</legend>
                    {product.variants.map(v => <label key={v.variantId}>
                        <input type="radio" name="size" checked={size === v.variantId} onChange={() => setSize(v.variantId)} />
                        <span>{v.name}</span><b>{money(v.pricePaise)}</b></label>)}
                </fieldset>
                {product.addonGroups.map(g => {
                    const id = g.addonGroupId;
                    const selected = picks[id] ?? {};
                    const distinct = Object.keys(selected).length;
                    return <fieldset key={id}><legend>{g.name}</legend>
                        <p>{g.minSelections ? "Minimum " + g.minSelections : "Optional"} · {distinct} of {g.maxSelections} types selected</p>
                        <p>Adjust portions per item with − and +.</p>
                        {g.options.map(o => {
                            const n = selected[o.optionId] ?? 0;
                            const locked = n === 0 && distinct >= g.maxSelections;
                            const atLimit = o.maxQuantity != null && n >= o.maxQuantity;
                            const adjust = (delta: number) => setPicks(old => changePortion(old, g, o.optionId, delta));
                            return <div key={o.optionId} className={s.portion} data-picked={n > 0}>
                                <label>
                                    <input type="checkbox" checked={n > 0} disabled={locked}
                                        onChange={() => adjust(n ? -n : 1)} />
                                    <span>{o.name} <small>{o.foodType.replace("_", "-")}</small>
                                        {o.maxQuantity != null && <small> · Max {o.maxQuantity} per item</small>}
                                        <span className={s.cost}>{o.pricePaise === 0 ? "Free" : money(o.pricePaise) + " each"}
                                            {n > 1 && o.pricePaise > 0 && <strong> · +{money(o.pricePaise * n)}</strong>}
                                        </span>
                                    </span>
                                </label>
                                <div className={s.steps} role="group" aria-label={o.name + " portions per item"}>
                                    <button type="button" className={s.icon} disabled={!n} aria-label={"Less " + o.name}
                                        onClick={() => adjust(-1)}><Minus size={16} /></button>
                                    <output aria-label={o.name + " quantity"}>{n}</output>
                                    <button type="button" className={s.icon} disabled={locked || atLimit} aria-label={"More " + o.name}
                                        onClick={() => adjust(1)}><Plus size={16} /></button>
                                </div>
                            </div>;
                        })}
                    </fieldset>;
                })}
            </div>
            <footer>
                {original && !single && <div className={s.quantity}>
                    Item quantity
                    <button className={s.icon} type="button" disabled={quantity <= 1} aria-label="Decrease quantity"
                        onClick={() => setQuantity(n => Math.max(1, n - 1))}><Minus size={16} /></button>
                    <b>{quantity}</b>
                    <button className={s.icon} type="button" aria-label="Increase quantity"
                        onClick={() => setQuantity(n => n + 1)}><Plus size={16} /></button>
                </div>}
                <div className={s.saveRow}>
                    {original && <button type="button" className={s.edit} onClick={close}>Cancel</button>}
                    <button className={s.primary} type="button"
                        disabled={!line || (original?.key === line.key && (single || original?.quantity === units))}
                        onClick={() => line && add({ ...line, quantity: units }, single)}>
                        {line ? (original ? "Save changes" : "Add to order") + " · " + money(line.unit * units)
                            : !size ? "Choose a size" : "Complete required selections"}
                    </button>
                </div>
            </footer>
        </div>
    </dialog>;
}

const modes = ["Dine-in", "Takeaway", "Home delivery"] as const;
type OrderMode = typeof modes[number];
const blankDetails = { table: "", name: "", phone: "", address: "", fee: "" };

function deliveryPaise(input: string): number | null {
    const value = input.trim();
    if (!value) return 0;
    if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(value)) return null;
    const [whole, fraction = ""] = value.split(".");
    const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isSafeInteger(amount) ? amount : null;
}

type DraftAdjustments = {
    discountMode: "Percent" | "Fixed";
    discount: string;
    taxMode: "Off" | "Added" | "Included";
    rate: string;
};
const noAdjustments: DraftAdjustments = { discountMode: "Percent", discount: "", taxMode: "Off", rate: "" };

// Order-wide rounding to the nearest paise, with halves rounded up.
function portionOf(value: number, numerator: number, denominator: number) {
    const d = BigInt(denominator);
    return Number((BigInt(value) * BigInt(numerator) + d / BigInt(2)) / d);
}

function draftTotals(subtotal: number, fee: number | null, settings: DraftAdjustments) {
    if (!Number.isSafeInteger(subtotal) || subtotal < 0) return { error: "Check item amounts." };
    const discountInput = deliveryPaise(settings.discount);
    const percentage = settings.discountMode === "Percent";
    if (discountInput === null || discountInput > (percentage ? 10000 : subtotal)) {
        return { error: percentage ? "Enter a discount from 0 to 100% with up to two decimals."
            : "Enter a non-negative discount up to the subtotal with up to two decimals." };
    }
    const discount = percentage ? portionOf(subtotal, discountInput, 10000) : discountInput;
    const net = subtotal - discount;
    const rate = settings.taxMode === "Off" ? 0 : deliveryPaise(settings.rate);
    if (rate === null || rate > 10000 || (settings.taxMode !== "Off" && !settings.rate.trim())) {
        return { error: "Enter a tax rate from 0 to 100% with up to two decimals." };
    }
    const included = settings.taxMode === "Included";
    const tax = portionOf(net, rate, included ? 10000 + rate : 10000);
    if (fee === null) return { error: "Check the delivery charge." };
    const payable = net + (included ? 0 : tax) + fee;
    if (!Number.isSafeInteger(payable)) return { error: "Order amount is too large." };
    return { discount, tax, payable };
}

function Billing({ menu:initialMenu, outletName, initialPolicy }: { menu: Menu; outletName: string; initialPolicy: RuleData }) {
    const {userId:offlineActor}=useAuth();
    const [menu,setMenu]=useState(initialMenu);
    const [claim,setClaim]=useState<Claim|null>(null);
    const [category, setCategory] = useState("");
    const [search, setSearch] = useState("");
    const [selection, setSelection] = useState<Selection | null>(null);
    const [cart, setCart] = useState<Line[]>([]);
    const [mode, setMode] = useState<OrderMode>("Dine-in");
    const [details, setDetails] = useState(blankDetails);
    const delivery = mode === "Home delivery";
    const subtotal = total(cart);
    const fee = delivery ? deliveryPaise(details.fee) : 0;
    const [member,setMember]=useState<Member|null>(null);
    const [code,setCode]=useState("");
    const reward=!!member&&member.reward!=="none";
    const [manual, setAdjustments] = useState<DraftAdjustments>(noAdjustments);
    const adjustments:DraftAdjustments=reward?{...noAdjustments,discountMode:"Fixed",discount:(member!.discount/100).toFixed(2)}:manual;
    const [policy, setPolicy] = useState(initialPolicy);
    const { rules } = policy;
    const discountValue = deliveryPaise(adjustments.discount);
    const limitExceeded = discountValue !== null && !discountAllowed(subtotal, adjustments.discountMode, discountValue, rules);
    const bill = limitExceeded ? { error: "Maximum discount is " + rules.maxDiscountBps / 100 + "% of the subtotal.",
        payable: undefined, tax: undefined, discount: undefined }
        : draftTotals(subtotal, cart.length ? fee : 0, { ...adjustments, taxMode: rules.taxMode, rate: String(rules.taxBps / 100) });
    const amount = bill.payable ?? null;
    const draft:HoldDraft|null=cart.length && amount!==null && fee!==null && discountValue!==null?{
                                mode, table: mode === "Dine-in" ? details.table : "",
                                name: mode === "Dine-in" ? "" : details.name,
                                phone: mode === "Dine-in" ? "" : details.phone,
                                address: delivery ? details.address : "", fee, version: rules.version,
                                discountMode: adjustments.discountMode, discount: discountValue,
                                lines: cart.map(({ productId, variantId, quantity, choices }) =>
                                    ({ productId, variantId, quantity, choices })),
                            }:null;
    function updateDetail(key: keyof typeof blankDetails, value: string) {
        setDetails(previous => ({ ...previous, [key]: value }));
    }
    const order = useRef<HTMLElement>(null);
    const [locked, setLocked] = useState(false);
    const [receipt, setReceipt] = useState("");
    const visible = menu.products.filter(p => (!category || category === p.categoryId) &&
        p.name.toLowerCase().includes(search.trim().toLowerCase()));
    const count = cart.reduce((n, row) => n + row.quantity, 0);
    function add(item: Line, single = false) {
        const original = selection?.original;
        setCart(old => original ? editLine(old, original, item, single) : addLine(old, item));
        setSelection(null);
    }
    function change(key: string, delta: number) {
        if (cart.length === 1 && cart.some(row => row.key === key && row.quantity + delta <= 0)) {
            setCode("");setMember(null);
            setAdjustments(noAdjustments);
        }
        setCart(old => old.map(r => r.key === key ? { ...r, quantity: r.quantity + delta } : r).filter(r => r.quantity > 0));
    }
    return <div className={s.root}>
        <div className={s.layout}>
            <section inert={locked} className={s.catalog} aria-label="Products">
                <div className={s.row}>
                    <h2 className="font-anton text-2xl">Order menu</h2>
                    <span className={s.branch}><Store size={16} />{outletName}</span>
                </div>
                <Payments outletId={menu.outletId} outletName={outletName} />
                <OrderHistory menu={menu} outletId={menu.outletId} outletName={outletName} />
                <Tables key={"tables-"+menu.outletId} outletId={menu.outletId} outletName={outletName}
                    blocked={!!claim||cart.length>0||locked} choose={table=>{
                        setMode("Dine-in");setDetails({...blankDetails,table});setReceipt("");setSearch("");setCategory("");
                    }}/>
                <Register key={menu.outletId} outletId={menu.outletId} outletName={outletName} />
                <PrintSettings key={"printer-"+menu.outletId} outletId={menu.outletId} outletName={outletName} />
                {offlineActor && <a className="rounded-xl border bg-white p-3 font-bold text-red-700" target="_blank" rel="noopener noreferrer"
                    href={"/offline/terminal.html#"+encodeURIComponent(JSON.stringify([menu.outletId,offlineActor,outletName]))}>Offline orders</a>}
                <PaymentDemo key={"practice-"+menu.outletId} />
                <label className={s.search}><Search size={19} />
                    <input aria-label="Search products" type="search" placeholder="Search products…" value={search} onChange={e => setSearch(e.target.value)} />
                </label>
                <div className={s.tabs}>
                    {[{ categoryId: "", name: "All" }, ...menu.categories].map(c =>
                        <button key={c.categoryId} type="button" aria-pressed={category === c.categoryId}
                            onClick={() => setCategory(c.categoryId)}>{c.name}</button>)}
                </div>
                {!visible.length && <p role="status">{menu.products.length ? "No matching products." : "No products available at this outlet."}</p>}
                <div className={s.grid}>
                    {visible.map(p => {
                        const prices = p.variants.map(v => v.pricePaise);
                        const min = Math.min(...prices);
                        return <button type="button" className={s.card} key={p.productId} onClick={() => {
                            if (p.variants.length === 1 && !p.addonGroups.length) {
                                const item = makeLine(p, p.variants[0]?.variantId ?? "", {});
                                if (item) add(item);
                            } else setSelection({ product: p });
                        }}>
                            <Picture product={p} />
                            <strong>{p.name}</strong>
                            <small>{p.variants.length === 1 ? p.variants[0]?.name : p.variants.length + " sizes"}{p.addonGroups.length > 0 && " · Add-ons"}</small>
                            <span className={s.price}>{min !== Math.max(...prices) && "From "}{money(min)}<Plus size={28} /></span>
                        </button>;
                    })}
                </div>
            </section>
            <aside ref={order} className={s.order} aria-label="Current order">
                <div className={s.row}><h2 className="font-anton text-2xl">Current order</h2>
                    <span className={s.count} aria-live="polite">{count} {count === 1 ? "item" : "items"}</span></div>
                <HeldOrders key={claim?.id??"new"} outletId={menu.outletId} draft={draft} claim={claim} locked={locked||!!member||!!code}
                    empty={!cart.length&&!Object.values(details).some(Boolean)}
                    clear={message=>{
                        setCode("");setMember(null);setClaim(null);setCart([]);setDetails(blankDetails);setMode("Dine-in");
                        setAdjustments(noAdjustments);setReceipt(message);setSearch("");setCategory("");
                    }}
                    resume={(lease,d,lines,fresh,current)=>{
                        setCode("");setMember(null);setMenu(fresh);setPolicy(current);setClaim(lease);setCart(lines);setMode(d.mode);
                        setDetails({name:d.name,table:d.table,address:d.address,phone:d.phone,fee:d.fee?(d.fee/100).toFixed(2):""});
                        setAdjustments({...noAdjustments,discountMode:d.discountMode,discount:d.discount?(d.discount/100).toFixed(2):""});
                        setSearch("");setCategory("");setReceipt("");order.current?.scrollTo({top:0});
                    }}/>
                {receipt && <div role="status" className="my-3 rounded-xl bg-green-50 p-3 text-sm font-bold text-green-900">Last saved · {receipt}</div>}
                <div inert={locked}>
                <Customers outletId={menu.outletId} owner={policy.owner} member={member} choose={m=>{if(m&&m.reward!=="none")setCode("");setMember(m);}}
                    canReward={(value,min)=>subtotal>=min&&subtotal>value&&discountAllowed(subtotal,"Fixed",value,rules)} />
                <RuleEditor data={policy} apply={setPolicy} />
                <div className={s.fulfilment}>
                    <div className={s.modeChoice} role="group" aria-label="Order type">
                        {modes.map(value => <button key={value} type="button" aria-pressed={mode === value}
                            onClick={() => setMode(value)}>{value}</button>)}
                    </div>
                    {mode === "Dine-in" ? <label>Table number
                        <input autoComplete="off" maxLength={24} placeholder="e.g. 12 or A4" required
                            value={details.table} onChange={e => updateDetail("table", e.target.value)} />
                    </label> : <>
                        <label>Customer name{!delivery && " (optional)"}
                            <input autoComplete="off" maxLength={100} required={delivery} value={details.name}
                                onChange={e => updateDetail("name", e.target.value)} />
                        </label>
                        <label>Phone{!delivery && " (optional)"}
                            <input type="tel" autoComplete="off" maxLength={24} required={delivery} value={details.phone}
                                onChange={e => updateDetail("phone", e.target.value)} />
                        </label>
                        {delivery && <>
                            <label>Delivery address
                                <textarea autoComplete="off" rows={2} maxLength={400} required value={details.address}
                                    onChange={e => updateDetail("address", e.target.value)} />
                            </label>
                            <label>Delivery charge (₹)
                                <input inputMode="decimal" autoComplete="off" placeholder="0" value={details.fee}
                                    aria-invalid={fee === null} onChange={e => updateDetail("fee", e.target.value)} />
                            </label>
                            {fee === null && <span role="alert">Enter a valid non-negative charge with up to two decimal places.</span>}
                        </>}
                    </>}
                    {Object.values(details).some(Boolean) && <button type="button" className={s.clearDetails}
                        onClick={() => setDetails(blankDetails)}>Clear details for all types</button>}
                </div>
                {!cart.length && <div className={s.empty}><ShoppingBag size={40} strokeWidth={1.4} />
                    <strong>Your order is empty</strong><p>Choose a product to get started.</p></div>}
                <ul>{cart.map(item => <li key={item.key}>
                    <div className={s.row}><strong>{item.name}</strong><b>{money(item.unit * item.quantity)}</b></div>
                    <p>{item.detail}</p>
                    <div className={s.actions}>
                        <button type="button" className={s.icon} aria-label={"Decrease " + item.name} onClick={() => change(item.key, -1)}><Minus size={16} /></button>
                        <b>{item.quantity}</b>
                        <button type="button" className={s.icon} aria-label={"Increase " + item.name} onClick={() => change(item.key, 1)}><Plus size={16} /></button>
                        <button type="button" className={s.edit} aria-haspopup="dialog"
                            aria-label={"Edit " + item.name + " " + item.detail} onClick={() => {
                                const product = menu.products.find(p => p.productId === item.productId);
                                if (product) setSelection({ product, original: item });
                            }}><Pencil size={15} /> Edit</button>
                        <button type="button" className={s.icon} aria-label={"Remove " + item.name} onClick={() => change(item.key, -item.quantity)}><Trash2 size={16} /></button>
                    </div>
                </li>)}</ul>
                {cart.length>0&&!reward&&<Coupon menu={menu} code={code} change={value=>{setCode(value);if(value)setAdjustments(noAdjustments);}}/>}
                {cart.length > 0 && !reward && !code && <details className="mb-4 rounded-xl border border-border p-3">
                    <summary className="cursor-pointer text-sm font-bold">Discount &amp; tax</summary>
                    <div className={s.fulfilment}>
                        <div className={s.modeChoice} role="group" aria-label="Discount type">
                            {(["Percent", "Fixed"] as const).map(kind =>
                                <button type="button" key={kind} aria-pressed={adjustments.discountMode === kind}
                                    onClick={() => setAdjustments(old => old.discountMode === kind ? old :
                                        { ...old, discountMode: kind, discount: "" })}>
                                    {kind === "Percent" ? "Percent (%)" : "Fixed (₹)"}
                                </button>)}
                        </div>
                        <label>Discount ({adjustments.discountMode === "Percent" ? "%" : "₹"})
                            <input aria-label="Discount value" inputMode="decimal" placeholder="0" autoComplete="off"
                                value={adjustments.discount} onChange={e => setAdjustments({ ...adjustments, discount: e.target.value })} />
                        </label>
                        <p>Discount limit {rules.maxDiscountBps / 100}%. Business tax is {rules.taxMode === "Off" ? "off" : rules.taxBps / 100 + "% " + rules.taxMode.toLowerCase()}. Delivery is separate.</p>
                        <button type="button" className={s.clearDetails} onClick={() => setAdjustments(noAdjustments)}>Reset discount</button>
                    </div>
                </details>}
                </div>
                <div className={s.summary}>
                    <div className={s.row}><strong>Subtotal</strong><b>{money(subtotal)}</b></div>
                    {bill.error && <p role="alert"><strong className="text-tomato">{bill.error}</strong></p>}
                    {bill.discount != null && bill.discount > 0 && <div className={s.row}>
                        <span>Discount</span><span>−{money(bill.discount)}</span>
                    </div>}
                    {!code && bill.tax != null && rules.taxMode !== "Off" && <div className={s.row}>
                        <span>Tax ({rules.taxBps / 100}% {rules.taxMode.toLowerCase()})</span><span>{money(bill.tax)}</span>
                    </div>}
                    {delivery && cart.length > 0 &&
                        <div className={s.row}><span>Delivery charge</span><span>{fee === null ? "—" : money(fee)}</span></div>}
                    {cart.length > 0 && <div className={s.row} aria-live="polite">
                        <strong>{code?"Before coupon":"Total"}</strong><b>{amount === null ? "—" : money(amount)}</b>
                    </div>}
                    {draft && amount !== null &&
                        <OrderAction coupon={code||undefined} outletId={menu.outletId} lock={setLocked} cart={cart} expected={amount}
                            draft={draft} claim={claim??undefined} member={member}
                            saved={message => {
                                setCode("");setMember(null); setClaim(null); setReceipt(message.replace(/ · Unpaid$/, "")); setCart([]); setAdjustments(noAdjustments);
                                setDetails(blankDetails); setLocked(false);
                                order.current?.scrollTo({ top: 0 });
                            }} />}
                    {cart.length > 0 && <p>Review before placing. Unsaved drafts clear when you leave or switch outlets.</p>}</div>
            </aside>
        </div>
        {count > 0 && <button type="button" className={s.jump} onClick={() => order.current?.scrollIntoView({ block: "center" })}>
            <ShoppingBag size={18} /> View order ({count}) · {amount === null ? "Check total" : money(amount)}
        </button>}
        {selection && <Options {...selection} add={add} close={() => setSelection(null)} />}
    </div>;
}

function Session({ outletId, outletName }: Props) {
    const { getToken, isLoaded, isSignedIn } = useAuth();
    const token = useRef(getToken);
    const [attempt, setAttempt] = useState(0);
    const [menu, setMenu] = useState<Menu | null>(null);
    const [policy, setPolicy] = useState<RuleData | null>(null);
    const [error, setError] = useState("");
    useEffect(() => { token.current = getToken; }, [getToken]);
    useEffect(() => {
        if (!isLoaded || !isSignedIn) return;
        const ctrl = new AbortController();
        Promise.all([
            loadMenu(outletId, () => token.current(), ctrl.signal),
            requestRules(outletId, () => token.current(), undefined, ctrl.signal),
        ]).then(([data, saved]) => {
            if (!ctrl.signal.aborted) { setPolicy(saved); setMenu(data); }
        })
            .catch(err => { if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Could not load menu."); });
        return () => ctrl.abort();
    }, [outletId, attempt, isLoaded, isSignedIn]);
    if (isLoaded && !isSignedIn) return <p>Please sign in to start billing.</p>;
    if (error) return <div role="alert" className="rounded-card bg-white p-5">{error}
        <button type="button" className="ml-3 font-bold text-tomato underline" onClick={() => { setError(""); setAttempt(x => x + 1); }}>Retry</button></div>;
    if (!menu || !policy) return <p role="status">Loading the menu for {outletName}…</p>;
    return <Billing initialPolicy={policy} menu={menu} outletName={outletName} />;
}

export default function PosContent(props: Props) {
    const { userId } = useAuth();
    return <Session key={JSON.stringify([userId, props.outletId])} {...props} />;
}
