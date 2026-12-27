"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./SalesReports.module.css";
const methods=["Cash","UPI","Card"] as const;
type Method=typeof methods[number];
type Totals={received:number;inflow:Record<Method,number>;outflow:Record<Method,number>;orders:number;cancelled:number;cancelledValue:number;refunded:number;refundDue:number;unpaid:number;paid:number;
    subtotal:number;discount:number;addedTax:number;includedTax:number;delivery:number;collected:number;
    methods:Record<Method,number>;counts:Record<Method,number>};
type Data={outletId:string;from:string;to:string;total:Totals;days:(Totals&{date:string})[];
    products:{name:string;id:string;units:number;gross:number}[]};
const rupee=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const money=(v:number)=>rupee.format(v/100);
const decimal=(v:number)=>(v/100).toFixed(2);
const localDay=(offset=0)=>new Date(Date.now()+19800000+86400000*offset).toISOString().slice(0,10);
function csv(rows:(string|number)[][]){
    return "\uFEFF"+rows.map(row=>row.map(cell=>{
        let text=String(cell).replace(/[\r\n\t]/g," ");
        if(/^[\s\u0000-\u001f]*[=+@-]/.test(text))text="'"+text;
        return '"'+text.replaceAll('"','""')+'"';
    }).join(",")).join("\r\n");
}
function download(d:Data,products:boolean){
    const rows=products?[
        ["Outlet ID","From IST","Through IST","Product ID","Product","Units","Gross items INR"],
        ...d.products.map(x=>[d.outletId,d.from,d.to,x.id,x.name,x.units,decimal(x.gross)])
    ]:[
        ["Outlet ID","Date IST","Placed","Cancelled","Cancelled value INR","Still unpaid","Paid","Item subtotal INR","Discount INR","Added tax INR","Included tax INR","Delivery INR","Collected INR","Refund due by payment date INR","Refunds recorded INR",...methods.flatMap(m=>[m+" count",m+" INR"]),"Payments received INR","Net payments INR",...methods.flatMap(m=>[m+" received INR",m+" refunded INR",m+" net INR"])],
        ...d.days.map(x=>[d.outletId,x.date,x.orders,x.cancelled,decimal(x.cancelledValue),x.unpaid,x.paid,
            ...[x.subtotal,x.discount,x.addedTax,x.includedTax,x.delivery,x.collected,x.refundDue,x.refunded].map(decimal),
            ...methods.flatMap(m=>[x.counts[m],decimal(x.methods[m])]),decimal(x.received),decimal(x.received-x.refunded),
            ...methods.flatMap(m=>[x.inflow[m],x.outflow[m],x.inflow[m]-x.outflow[m]].map(decimal))])
    ];
    const url=URL.createObjectURL(new Blob([csv(rows)],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=url;a.download=[products?"products":"daily",d.outletId,d.from,d.to].join("-")+".csv";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
export default function SalesReports({outletId,outletName}:{outletId:string;outletName:string}){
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
            const r=await fetch(base+"/api/outlets/"+outletId+"/pos/reports?"+new URLSearchParams({from:first,to:last}),{
                cache:"no-store",headers:{Authorization:"Bearer "+token},signal:AbortSignal.any([control.signal,AbortSignal.timeout(30000)])
            });
            const d=await r.json();
            if(!r.ok||d?.outletId!==outletId||d.from!==first||d.to!==last||!d.total||!Array.isArray(d.days)||!Array.isArray(d.products))
                throw Error(d?.message||"Could not verify this report.");
            if(!control.signal.aborted)show(d);
        }catch(e){if(!control.signal.aborted)warn(e instanceof Error?e.message:"Could not load report.");}
        finally{if(!control.signal.aborted)setBusy(false);}
    }
    const t=data?.total;
    return <>
        <button type="button" onClick={()=>{modal.current?.showModal();void load(localDay(),localDay());}}>Sales reports</button>
        <dialog className={s.box} ref={modal} aria-label="Sales reports" onClose={()=>active.current?.abort()}>
            <div className={s.head}><div><h2>Sales reports</h2><small>{outletName} · IST</small></div>
                <button type="button" onClick={()=>modal.current?.close()}>Close</button></div>
            <form onSubmit={e=>{e.preventDefault();void load(from,to);}}>
                <label>From<input required type="date" value={from} onChange={e=>{setFrom(e.target.value);show(null);}} disabled={busy}/></label>
                <label>Through<input required type="date" min={from} value={to} onChange={e=>{setTo(e.target.value);show(null);}} disabled={busy}/></label>
                <button className={s.run} disabled={busy}>Run report</button>
                {[1,7,30].map(n=><button type="button" key={n} onClick={()=>load(localDay(1-n),localDay())}>{n===1?"Today":"Last "+n+" days"}</button>)}
            </form>
            {busy&&<p role="status">Calculating sales…</p>}
            {error&&<p role="alert">{error}</p>}
            {data&&t&&<>
                <div className={s.cards}>
                    <div>Sales excluding cancellations<strong>{money(t.collected)}</strong>{t.paid} paid orders</div>
                    <div>Orders placed<strong>{t.orders}</strong>{t.unpaid} still unpaid</div>
                    <div>Cancelled<strong>{t.cancelled}</strong>{money(t.cancelledValue)} excluded</div>
                    <div>Average paid bill<strong>{t.paid?money(Math.round(t.collected/t.paid)):"—"}</strong>Per payment</div>
                </div>
                {t.refunded>0&&<p>Refunds recorded during this period · <strong>{money(t.refunded)}</strong>. Cancelled sales are already excluded from collections.</p>}
                {t.refundDue>0&&<p role="status">Refunds due on payments from this period · <strong>{money(t.refundDue)}</strong>. Collections exclude cancelled sales. Record returned amounts in Order history.</p>}
                <div className={s.split}>
                    <section><h3>Collection details</h3>
                        <p>Item subtotal <b>{money(t.subtotal)}</b></p>
                        <p>Discounts <b>−{money(t.discount)}</b></p>
                        <p>Added tax <b>{money(t.addedTax)}</b></p>
                        <p>Delivery <b>{money(t.delivery)}</b></p>
                        <small>Tax already included in prices · {money(t.includedTax)}</small>
                    </section>
                    <section><h3>Sales by payment method</h3><small>A split bill counts once for each method used and once in paid orders.</small>
                        {methods.map(m=><p key={m}>{m} · {t.counts[m]}<b>{money(t.methods[m])}</b></p>)}
                        <p>Total <b>{money(t.collected)}</b></p>
                    </section>
                </div>
                <h3>Payment activity</h3>
                <small>Includes payments on cancelled orders. Refunds count on their recording date. Amounts still due have no effect until recorded. Cash excludes change.</small>
                <div className={s.scroll}><table>
                    <thead><tr><th>Method</th><th>Received</th><th>Refunded</th><th>Net payments</th></tr></thead>
                    <tbody>{methods.map(m=><tr key={m}><td>{m}</td><td>{money(t.inflow[m])}</td>
                        <td>{money(t.outflow[m])}</td><td>{money(t.inflow[m]-t.outflow[m])}</td></tr>)}
                        <tr><td><b>Total</b></td><td>{money(t.received)}</td><td>{money(t.refunded)}</td><td><b>{money(t.received-t.refunded)}</b></td></tr>
                    </tbody>
                </table></div>
                <div className={s.head}><h3>Product sales</h3><button type="button" disabled={!data.products.length} onClick={()=>download(data,true)}>Products CSV</button></div>
                <small>Paid items including add-ons, before discounts, added tax and delivery.</small>
                {!data.products.length?<p>No paid products in this range.</p>:<div className={s.scroll}><table><thead><tr><th>Product</th><th>Units</th><th>Gross</th></tr></thead>
                    <tbody>{data.products.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.units}</td><td>{money(p.gross)}</td></tr>)}</tbody></table></div>}
                <div className={s.head}><h3>Daily sales</h3><button type="button" onClick={()=>download(data,false)}>Daily CSV</button></div>
                <small>Placement date determines order counts and cancellations. Payment date determines collections and product sales.</small>
                <div className={s.scroll}><table><thead><tr><th>Date</th><th>Placed</th><th>Cancelled</th><th>Paid</th><th>Collected</th></tr></thead>
                    <tbody>{data.days.map(x=><tr key={x.date}><td>{x.date}</td><td>{x.orders}</td><td>{x.cancelled}</td><td>{x.paid}</td><td>{money(x.collected)}</td></tr>)}</tbody></table></div>
            </>}
        </dialog>
    </>;
}
