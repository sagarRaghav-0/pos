"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Recipes.module.css";
type Entry={_id:string;name:string;kind:string;reason:string;unit:string;before:number;after:number;
    delta:number;changePaise:number|null;at:string;by:string};
type Data={owner:boolean;choices:{id:string;name:string;unit:string;balance:number;version:number}[];
    rows:Entry[];page:number;more:boolean};
const qty=(n:number)=>(n/1000).toLocaleString("en-IN",{maximumFractionDigits:3});
function Detail({row}:{row:Entry}){
    const waste=row.kind!=="Physical count",value=row.changePaise;
    return <><div className={s.row}><b>{row.name} · {row.kind}</b>
        <strong>{qty(row.before)} → {qty(row.after)} {row.unit}</strong></div>
        <p>{row.reason}</p>
        <div className={s.row}>{waste?"Waste cost":"Value change"}
        <b>{value==null?"Cost unavailable":((waste?Math.abs(value):value)/100).toLocaleString("en-IN",{style:"currency",currency:"INR"})}</b></div></>;
}
export default function Adjustments({outletId,outletName,reload}:{outletId:string;outletName:string;reload:()=>void}){
    const {getToken}=useAuth(),dialog=useRef<HTMLDialogElement>(null),pending=useRef(false);
    const [data,set]=useState<Data|null>(null),[busy,lock]=useState(false),[error,warn]=useState("");
    const [id,select]=useState(""),[kind,choose]=useState("Expired"),[amount,enter]=useState(""),[reason,note]=useState("");
    const [review,show]=useState<Entry|null>(null),[message,tell]=useState("");
    const key=useRef("");
    const item=data?.choices.find(i=>i.id===id),count=kind==="Physical count";
    function clear(){select("");choose("Expired");enter("");note("");show(null);}
    async function run(action="list",page=0){
        if(pending.current)return;
        pending.current=true;lock(true);warn("");tell("");
        try{
            const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Check your login and API settings.");
            const url=base+"/api/outlets/"+outletId+"/pos/adjustments";
            async function api(path:string,body?:string){
                const r=await fetch(url+path,{method:body?"POST":"GET",cache:"no-store",signal:AbortSignal.timeout(25000),
                    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body});
                const json=await r.json();
                if(!r.ok||json.outletId!==outletId)throw Error(json.message||"Cannot verify outlet.");
                return json;
            }
            if(action!=="list"){
                if(action==="preview")key.current=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
                const result=await api("/"+action,JSON.stringify({id,kind,amount,reason,version:item?.version,key:key.current}));
                if(action==="preview"){show(result.result);return;}
                tell("Saved for "+outletName+".");reload();
            }
            clear();set(null);set(await api("?page="+page));
        }catch(e){
            warn((e instanceof Error?e.message:"Connection failed.")+(action==="confirm"?" Check history before entering another adjustment.":""));
            if(action==="confirm"){clear();set(null);reload();}
        }finally{lock(false);pending.current=false;dialog.current?.scrollTo(0,0);}
    }
    return <>
        <button type="button" onClick={()=>{dialog.current?.showModal();void run();}}>Wastage &amp; adjustments</button>
        <dialog className={s.box} ref={dialog} aria-label="Wastage and adjustments" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Wastage &amp; adjustments</h2><small>{outletName} · IST</small></div>
                <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
            {busy?<p>Loading…</p>:review?<section>
                <h3>Review adjustment · {outletName}</h3><Detail row={review}/>
                <p>Confirming updates this outlet immediately and records your user ID. Corrections require another entry.</p>
                <div className={s.actions}><button onClick={()=>show(null)}>Go back</button>
                    <button className={s.primary} onClick={()=>run("confirm")}>Confirm adjustment</button></div>
            </section>:<>
                {data?.owner&&(data.choices.length?<section>
                    <h3>Record waste or correct a count</h3>
                    <div className={s.part}>
                        <label>Ingredient<select value={id} onChange={e=>{select(e.target.value);enter("");}}>
                            <option value="">Choose ingredient</option>
                            {data.choices.map(i=><option key={i.id} value={i.id}>{i.name} · {qty(i.balance)} {i.unit}</option>)}
                        </select></label>
                        <label>Type<select value={kind} onChange={e=>{choose(e.target.value);enter("");}}>
                            {["Expired","Spoiled","Damaged","Other waste","Physical count"].map(k=><option key={k}>{k}</option>)}
                        </select></label>
                    </div>
                    <p>{count?"Enter the entire quantity counted. This replaces the recorded balance.":"Enter only the amount discarded. This reduces the balance."}</p>
                    <div className={s.part} style={{gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,15rem),1fr))"}}>
                        <label>{count?"Actual count":"Quantity wasted"} {item?.unit}
                            <input inputMode="decimal" value={amount} onChange={e=>enter(e.target.value)}/></label>
                        <label>Reason<input maxLength={240} value={reason} onChange={e=>note(e.target.value)} placeholder="Explain the change"/></label>
                    </div>
                    <button className={s.primary} disabled={!item||!amount||reason.replace(/\s/g,"").length<3} onClick={()=>run("preview")}>Review adjustment</button>
                </section>:<p>Set opening stock for an active ingredient first.</p>)}
                <div className={s.head}><h3>Adjustment history</h3><button onClick={()=>run()}>Refresh &amp; clear draft</button></div>
                {data&&!data.rows.length&&<p>No adjustments here yet.</p>}
                {data?.rows.map(r=><article key={r._id}><small style={{overflowWrap:"anywhere"}}>{new Date(r.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} · {r.by}</small><Detail row={r}/></article>)}
                {data&&<div className={s.actions}><button disabled={!data.page} onClick={()=>run("list",data.page-1)}>Previous</button>
                    Page {data.page+1}<button disabled={!data.more} onClick={()=>run("list",data.page+1)}>Next</button></div>}
            </>}
        </dialog>
    </>;
}
