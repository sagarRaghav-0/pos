"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./SalesReports.module.css";

type Entry={at:string;reason:string;by:string;id:string};
type Row=Entry&{value:number;due:number;previous:string;state:string;mode:string;table:string;cancelledHere:boolean;
    parts:{method:string;amount:number;left:number}[];
    refunds:(Entry&{method:string;amount:number;here:boolean})[]};
type Data={outletId:string;rows:Row[];total:{cancelled:number;value:number;returned:number;due:number}};
const day=(offset=0)=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);
const stamp=(v:string)=>new Date(Date.parse(v)+19800000).toISOString().slice(0,19).replace("T"," ");
const money=(v:number)=>"₹"+(v/100).toFixed(2);
const refNo=(v:string)=>"#"+v.slice(0,8).toUpperCase();
export function activityCsv(data:Data){
    const rows=[["Outlet","Order","Event","Time IST","Method","Event amount INR","Recorded by","Reason","Event ID"]];
    for(const o of data.rows){
        if(o.cancelledHere)rows.push([data.outletId,o.id,"Cancellation",stamp(o.at),o.parts.map(x=>x.method).join(" + ")||"Unpaid",
            (o.value/100).toFixed(2),o.by,o.reason,o.id]);
        for(const r of o.refunds)if(r.here)rows.push([data.outletId,o.id,"Refund",stamp(r.at),r.method,(r.amount/100).toFixed(2),r.by,r.reason,r.id]);
    }
    return "\uFEFF"+rows.map(row=>row.map(v=>{
        const t=String(v??"").replace(/[\r\n\t]/g," ");
        return '"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(t)?"'":"")+t.replaceAll('"','""')+'"';
    }).join(",")).join("\r\n");
}
function download(data:Data){
    const url=URL.createObjectURL(new Blob([activityCsv(data)],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="cancellations-"+data.outletId+".csv";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
export default function CancellationLog({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null),active=useRef<AbortController|null>(null);
    const [from,start]=useState(""),[to,end]=useState(""),[ref,search]=useState("");
    const [due,setDue]=useState(false),[busy,setBusy]=useState(false),[error,warn]=useState("");
    const [data,show]=useState<Data|null>(null),[page,go]=useState(0);
    async function load(onlyDue:boolean,first=from,last=to,reference=ref){
        active.current?.abort();
        const controller=new AbortController();active.current=controller;
        start(first);end(last);search(reference);setDue(onlyDue);show(null);warn("");go(0);setBusy(true);
        try{
            const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Check your session and API settings.");
            const q=new URLSearchParams({view:onlyDue?"due":"activity",from:first,to:last,ref:reference});
            const r=await fetch(base+"/api/outlets/"+outletId+"/pos/history/cancellations?"+q,{
                cache:"no-store",headers:{Authorization:"Bearer "+token},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])});
            const result=await r.json();
            if(!r.ok||result?.outletId!==outletId||!Array.isArray(result.rows)||!result.total)
                throw Error(result?.message||"Unable to verify this report.");
            if(!controller.signal.aborted)show(result);
        }catch(e){if(!controller.signal.aborted)warn(e instanceof Error?e.message:"Unable to load activity.");}
        finally{if(!controller.signal.aborted)setBusy(false);}
    }
    return <>
        <button type="button" onClick={()=>{modal.current?.showModal();void load(false,day(-6),day(),"");}}>Cancellations &amp; refunds</button>
        <dialog ref={modal} className={s.box} aria-label="Cancellations and refunds" onClose={()=>active.current?.abort()}>
            <div className={s.head}><div><h2>Cancellations &amp; refunds</h2><small>{outletName} · IST</small></div>
                <button onClick={()=>modal.current?.close()}>Close</button></div>
            <form onSubmit={e=>{e.preventDefault();void load(due);}}>
                <button type="button" className={due?"":s.run} onClick={()=>load(false)}>Activity</button>
                <button type="button" className={due?s.run:""} onClick={()=>load(true)}>Outstanding · all dates</button>
                {!due&&<><label>From<input disabled={busy} required type="date" value={from} onChange={e=>{start(e.target.value);show(null);}}/></label>
                    <label>Through<input disabled={busy} required type="date" min={from} value={to} onChange={e=>{end(e.target.value);show(null);}}/></label>
                    <button type="button" onClick={()=>load(false,day(),day())}>Today</button></>}
                <label>Order reference<input disabled={busy} placeholder="#F606BD03" maxLength={37} value={ref} onChange={e=>{search(e.target.value);show(null);}}/></label>
                <button disabled={busy}>Run report</button>
            </form>
            {busy&&<p role="status">Checking records…</p>}{error&&<p role="alert">{error}</p>}
            {data&&<>
                <small>{due?"Only open balances. Totals include the full history of these orders.":"Event totals follow cancellation and refund dates. Current balances include all repayments on matching orders."}</small>
                <div className={s.cards}>
                    <div>Still due<strong>{money(data.total.due)}</strong></div>
                    <div>Cancellations<strong>{data.total.cancelled}</strong></div>
                    <div>Cancelled bill value<strong>{money(data.total.value)}</strong></div>
                    <div>Refunds recorded<strong>{money(data.total.returned)}</strong></div>
                </div>
                <div className={s.head}><strong>{data.rows.length} matching orders</strong>
                    <button disabled={!data.rows.length} onClick={()=>download(data)}>Events CSV</button></div>
                {data.rows.slice(page*15,page*15+15).map(o=><details key={o.id} className="my-2 rounded-xl bg-white p-3 wrap-anywhere">
                    <summary className="cursor-pointer"><strong>{refNo(o.id)} · {o.mode} {o.table}</strong> · {o.state} · Due {money(o.due)}</summary>
                    <p>Cancelled {stamp(o.at)} · {o.previous.replaceAll("_"," ")} · {money(o.value)}</p>
                    <div>{o.reason}</div><small>Cancelled by {o.by}</small>
                    {o.parts.map(x=><p key={x.method}>{x.method} paid {money(x.amount)} <strong>Due {money(x.left)}</strong></p>)}
                    {o.refunds.map(r=><div className="mt-2 border-t pt-2" key={r.id}>
                        <strong>{money(r.amount)} · {r.method} · {stamp(r.at)}</strong>
                        <div>{r.reason}</div><small>{refNo(r.id)} · Recorded by {r.by}</small>
                    </div>)}
                </details>)}
                {data.rows.length>15&&<div className={s.head}><button disabled={!page} onClick={()=>go(page-1)}>Previous</button>
                    Page {page+1}<button disabled={(page+1)*15>=data.rows.length} onClick={()=>go(page+1)}>Next</button></div>}
                <small>Expand an order for its full history. Record repayments in POS / Billing → Order history.</small>
            </>}
        </dialog>
    </>;
}
