"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./SalesReports.module.css";
type Cost={known:number;unknown:number};
type Group={orders:number;units:number;net:number;known:number;missing:number;gross:number|null;percent:number|null};
type Data={prepared:Cost & {tickets:number;missing:number;adjusted:number|null};paid:Group;kitchen:Cost;waste:Cost;discarded:number;tickets:number;afterWaste:number|null;
    ingredients:(Cost&{name:string;unit:string;amount:number})[];products:(Group&{name:string})[]};
const money=(v:number|null)=>v===null?"—":(v/100).toLocaleString("en-IN",{style:"currency",currency:"INR"});
const pct=(n:number|null)=>n===null?"—":n.toFixed(2)+"%";
const localDay=(offset=0)=>new Date(Date.now()+19800000+86400000*offset).toISOString().slice(0,10);
export default function FoodCost({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null);
    const active=useRef<AbortController|null>(null);
    const [from,setFrom]=useState("");
    const [to,setTo]=useState("");
    const [busy,setBusy]=useState(false);
    const [error,warn]=useState("");
    const [data,show]=useState<Data|null>(null);
    async function load(first:string,last:string){
        active.current?.abort();
        const control=new AbortController();
        active.current=control;
        setFrom(first);setTo(last);setBusy(true);warn("");show(null);
        try{
            const token=await getToken();
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Check your session and API settings.");
            const r=await fetch(base+"/api/outlets/"+outletId+"/pos/food-cost?"+new URLSearchParams({from:first,to:last}),{
                cache:"no-store",headers:{Authorization:"Bearer "+token},signal:AbortSignal.any([control.signal,AbortSignal.timeout(30000)])
            });
            const d=await r.json();
            if(!r.ok||d?.outletId!==outletId||d.from!==first||d.to!==last||!d.paid||!Array.isArray(d.ingredients)||!Array.isArray(d.products))
                throw Error(d?.message||"Could not verify this report.");
            if(!control.signal.aborted)show(d);
        }catch(e){if(!control.signal.aborted)warn(e instanceof Error?e.message:"Could not load report.");}
        finally{if(!control.signal.aborted)setBusy(false);}
    }
    const t=data?.paid;
    return <>
        <button type="button" onClick={()=>{modal.current?.showModal();void load(localDay(),localDay());}}>Food cost &amp; profit</button>
        <dialog className={s.box} ref={modal} aria-label="Food cost &amp; profit" onClose={()=>active.current?.abort()}>
            <div className={s.head}><div><h2>Food cost &amp; profit</h2><small>{outletName} · IST</small></div>
                <button type="button" onClick={()=>modal.current?.close()}>Close</button></div>
            <form onSubmit={e=>{e.preventDefault();void load(from,to);}}>
                <label>From<input required type="date" value={from} onChange={e=>{setFrom(e.target.value);show(null);}} disabled={busy}/></label>
                <label>Through<input required type="date" min={from} value={to} onChange={e=>{setTo(e.target.value);show(null);}} disabled={busy}/></label>
                <button className={s.run} disabled={busy}>Run report</button>
                {[1,7,30].map(n=><button type="button" key={n} onClick={()=>load(localDay(1-n),localDay())}>{n===1?"Today":"Last "+n+" days"}</button>)}
            </form>
            {busy&&<p role="status">Calculating food costs…</p>}
            {error&&<p role="alert">{error}</p>}
            {data&&t&&<>
                <div className={s.cards}>
                    <div>Net food sales<strong>{money(t.net)}</strong>{t.orders} paid orders</div>
                    <div>Known paid food cost<strong>{money(t.known)}</strong>{t.missing} incomplete orders</div>
                    <div>Food gross profit<strong>{money(t.gross)}</strong>Margin {pct(t.percent)}</div>
                    <div>After waste<strong>{money(data.afterWaste)}</strong>Excludes overhead</div>
                </div>
                <small>Payment date determines sales. Cancelled orders are excluded from gross profit. Prepared ingredients remain in kitchen consumption. Net sales exclude tax and delivery and include discounts. Profit uses saved ingredient costs only. Labour, packaging and overhead are excluded.</small>
                {!t.orders?<p>No paid orders in this period. Kitchen activity is shown below.</p>:t.missing>0?<p role="status">Some paid orders lack deductions or ingredient prices. Incomplete margins are hidden.</p>:null}
                <div className={s.split}>
                    <section><h3>Kitchen consumption</h3><p>{data.tickets} tickets <b>{money(data.kitchen.known)} known</b></p>
                        <small>By preparation date, including unpaid tickets. Unpriced deductions · {data.kitchen.unknown}</small></section>
                    <section><h3>Waste</h3><p>{data.discarded} entries <b>{money(data.waste.known)} known</b></p>
                        <small>By adjustment date, excluding physical counts. Unpriced entries · {data.waste.unknown}</small></section>
                </div>
                <div className={s.split}>
                    <section><h3>Prepared cancellations</h3>
                        <p>{data.prepared.tickets} tickets <b>{money(data.prepared.known)} known</b></p>
                        <small>By preparation date. Recorded deductions are already included in kitchen consumption. No stock is restored.</small>
                    </section>
                    <section><h3>After waste and prepared cancellations</h3>
                        <p><strong>{money(data.prepared.adjusted)}</strong></p>
                        {data.prepared.unknown||data.prepared.missing?<small>Incomplete costs · {data.prepared.missing} missing tickets · {data.prepared.unknown} unpriced deductions</small>:
                        <small>Food gross profit less waste and ingredients used for cancelled orders. Excludes overhead.</small>}
                    </section>
                </div>
                <h3>Ingredient usage</h3>
                {data.ingredients.length?<div className={s.scroll}><table><thead><tr><th>Ingredient</th><th>Used</th><th>Known cost</th></tr></thead>
                    <tbody>{data.ingredients.map((r,i)=><tr key={i}><td>{r.name}</td><td>{(r.amount/1000).toLocaleString("en-IN",{maximumFractionDigits:3})} {r.unit}</td>
                    <td>{r.unknown&&!r.known?"Unavailable":money(r.known)+(r.unknown?" (partial)":"")}</td></tr>)}</tbody></table></div>:<p>No kitchen deductions.</p>}
                <h3>Paid product profitability</h3>
                <small>Sizes and add-ons are grouped with the product. Mixed-product orders stay together because deductions are recorded per ticket.</small>
                {data.products.length?<div className={s.scroll}><table><thead><tr><th>Product</th><th>Units</th><th>Net sales</th><th>Known cost</th><th>Profit</th><th>Margin</th></tr></thead>
                    <tbody>{data.products.map((r,i)=><tr key={i}><td>{r.name}{r.missing>0&&<small>{r.missing} incomplete</small>}</td>
                    <td>{r.units}</td><td>{money(r.net)}</td><td>{money(r.known)}</td><td>{money(r.gross)}</td><td>{pct(r.percent)}</td></tr>)}</tbody></table></div>:<p>No paid products.</p>}
            </>}
        </dialog>
    </>;
}
