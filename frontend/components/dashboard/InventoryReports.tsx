"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./SalesReports.module.css";
import {inventoryCsv,type InventoryTable} from "./inventoryCsv";
type Data={tables:InventoryTable[];outletId:string;asOf:string;from:string;to:string};
function download(t:InventoryTable,outlet:string,period:string,id:string){
    const url=URL.createObjectURL(new Blob([inventoryCsv(t,outlet,period)],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");
    link.href=url;
    link.download=[t.title,id,period].join("-").replace(/[^a-z0-9-]+/gi,"_")+".csv";
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const localDay=(offset=0)=>new Date(Date.now()+19800000+86400000*offset).toISOString().slice(0,10);
export default function InventoryReports({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null);
    const active=useRef<AbortController|null>(null);
    const [from,setFrom]=useState("");
    const [to,setTo]=useState("");
    const [busy,setBusy]=useState(false);
    const [error,warn]=useState("");
    const [data,show]=useState<Data|null>(null);
    const [tab,setTab]=useState(0),[page,setPage]=useState(0);
    async function load(first:string,last:string){
        active.current?.abort();
        const control=new AbortController();
        active.current=control;
        setPage(0);setFrom(first);setTo(last);setBusy(true);warn("");show(null);
        try{
            const token=await getToken();
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Check your session and API settings.");
            const r=await fetch(base+"/api/outlets/"+outletId+"/pos/inventory-reports?"+new URLSearchParams({from:first,to:last}),{
                cache:"no-store",headers:{Authorization:"Bearer "+token},signal:AbortSignal.any([control.signal,AbortSignal.timeout(30000)])
            });
            const d=await r.json();
            if(!r.ok||d?.outletId!==outletId||d.from!==first||d.to!==last||!Array.isArray(d.tables)||d.tables.length!==6)
                throw Error(d?.message||"Could not verify this report.");
            if(!control.signal.aborted)show(d);
        }catch(e){if(!control.signal.aborted)warn(e instanceof Error?e.message:"Could not load report.");}
        finally{if(!control.signal.aborted)setBusy(false);}
    }
    const t=data?.outletId===outletId?data.tables[tab]:undefined;
    const period=!data?"":tab===0?"As of "+new Date(Date.parse(data.asOf)+19800000).toISOString().slice(0,19).replace("T"," "):data.from+" through "+data.to;
    const size=25;
    const currency=(v:number)=>v.toLocaleString("en-IN",{style:"currency",currency:"INR"});
    return <>
        <button type="button" onClick={()=>{setTab(0);modal.current?.showModal();void load(localDay(),localDay());}}>Inventory reports</button>
        <dialog className={s.box} ref={modal} aria-label="Inventory reports" onClose={()=>active.current?.abort()}>
            <div className={s.head}><div><h2>Inventory reports</h2><small>{outletName} · IST</small></div>
                <button type="button" onClick={()=>modal.current?.close()}>Close</button></div>
            <form onSubmit={e=>{e.preventDefault();void load(from,to);}}>
                <label>From<input required type="date" value={from} onChange={e=>{setFrom(e.target.value);show(null);}} disabled={busy}/></label>
                <label>Through<input required type="date" min={from} value={to} onChange={e=>{setTo(e.target.value);show(null);}} disabled={busy}/></label>
                <button className={s.run} disabled={busy}>Run report</button>
                {[1,7,30].map(n=><button type="button" key={n} onClick={()=>load(localDay(1-n),localDay())}>{n===1?"Today":"Last "+n+" days"}</button>)}
            </form>
            {busy&&<p role="status">Loading inventory…</p>}
            {error&&<p role="alert">{error}</p>}
            {data&&t&&<>
                <small>Current stock shows the latest balances. Dates filter activity only.</small>
                <div style={{display:"flex",flexWrap:"wrap",gap:6,margin:"14px 0"}}>
                    {data.tables.map((v,i)=><button key={v.title} aria-pressed={tab===i} className={tab===i?s.run:undefined}
                        onClick={()=>{setPage(0);setTab(i);}}>{v.title}</button>)}
                </div>
                <div className={s.head}>
                    <div><h3>{t.title}</h3><small>{period} IST</small></div>
                    <button className={s.run} disabled={!t.rows.length} onClick={()=>download(t,outletName,period,outletId)}>Download CSV ({t.rows.length})</button>
                </div>
                {t.label&&<p><strong>{t.label}</strong><strong>{currency(t.known/100)}</strong></p>}
                {t.unknown>0&&<p role="status">Partial total · {t.unknown} unpriced. Missing costs are excluded.</p>}
                <small>{t.detail}</small>
                {t.rows.length>0?<div key={tab+"-"+page} className={s.scroll}>
                    <table style={{whiteSpace:"nowrap"}}><thead><tr>{t.headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
                    <tbody>{t.rows.slice(page*size,(page+1)*size).map((r,i)=><tr key={i}>{r.map((v,j)=>
                        <td key={j}>{v===null?"—":typeof v==="number"?(t.headers[j]?.endsWith("INR")?currency(v):v.toLocaleString("en-IN")):v}</td>)}</tr>)}</tbody></table>
                </div>:<p>{tab?"No activity in this period.":"No ingredients found."}</p>}
                {t.rows.length>size&&<div className={s.head}>
                    <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
                    Page {page+1} of {Math.ceil(t.rows.length/size)}
                    <button disabled={(page+1)*size>=t.rows.length} onClick={()=>setPage(page+1)}>Next</button>
                </div>}
            </>}
        </dialog>
    </>;
}
