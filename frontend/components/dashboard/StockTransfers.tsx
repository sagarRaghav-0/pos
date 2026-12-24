"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./SalesReports.module.css";
type Product={name:string;unit:string};
type Summary=Product&{origin:string;destination:string;amount:number;cost:number;state:string};
type Data={outletId:string;owner:boolean;page:number;more:boolean;
    choices:(Product&{id:string;balance:number;version:number})[];
    outlets:{_id:string;name:string;city:string}[];
    rows:(Summary&{_id:string;source:string;target:string;at:string;closedAt?:string;note:string})[]};
type RequestData={key:string;action:"dispatch"|"receive"|"return";id?:string;target?:string;amount?:string;version?:number;note?:string};
type Review=Summary&{before:number;after:number;version:number};
const money=(n:number)=>(n/100).toLocaleString("en-IN",{style:"currency",currency:"INR"});
const qty=(n:number)=>(n/1000).toLocaleString("en-IN");
const time=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
const label={dispatch:"Dispatch",return:"Return to source",receive:"Receive"};
const select={display:"block",background:"white",border:"1px solid #ddd3c9",borderRadius:10,padding:10,maxWidth:"100%"};
export default function StockTransfers({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null),lock=useRef(false);
    const [data,setData]=useState<Data|null>(null);
    const [draft,setDraft]=useState<{body:RequestData;review:Review}|null>(null);
    const [busy,setBusy]=useState(false),[error,warn]=useState(""),[notice,tell]=useState("");
    const [id,pick]=useState(""),[target,choose]=useState(""),[amount,enter]=useState(""),[note,write]=useState("");
    const d=data?.outletId===outletId?data:null;
    const item=d?.choices.find(x=>x.id===id);
    async function api(path:string,body?:RequestData){
        const token=await getToken();
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!token||!base)throw Error("Check your session and API settings.");
        const r=await fetch(base+"/api/outlets/"+outletId+"/pos/transfers"+path,{
            headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},method:body?"POST":"GET",
            body:body?JSON.stringify(body):undefined,cache:"no-store",signal:AbortSignal.timeout(30000)
        });
        const json=await r.json();
        if(!r.ok||json?.outletId!==outletId)throw Error(json?.message||"Could not verify outlet.");
        return json;
    }
    async function run(page=0,body?:RequestData,commit=false){
        if(lock.current)return;
        lock.current=true;setBusy(true);warn("");tell("");
        try{
            if(body){
                const {result}=await api(commit?"/confirm":"/preview",body);
                if(!commit){
                    if(result.version==null)throw Error("Already submitted. Refresh history.");
                    setDraft({body:{...body,version:result.version},review:result});return;
                }
                tell("Transfer #"+body.key.slice(0,8)+" · "+result.state);
            }
            setDraft(null);setData(null);pick("");choose("");enter("");write("");
            setData(await api("?page="+page));
        }catch(e){warn((e instanceof Error?e.message:"Request failed.")+(commit?" Check history before retrying.":""));}
        finally{lock.current=false;setBusy(false);}
    }
    return <>
        <button type="button" onClick={()=>{modal.current?.showModal();void run();}}>Stock transfers</button>
        <dialog ref={modal} className={s.box} aria-label="Stock transfers" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Stock transfers</h2><small>{outletName} · IST</small></div>
                <button disabled={busy} onClick={()=>modal.current?.close()}>Close</button></div>
            {notice&&<p role="status">{notice}</p>}
            {busy&&<p role="status">Checking transfer records…</p>}
            {error&&<p role="alert">{error}<button disabled={busy} onClick={()=>run()}>Refresh history</button></p>}
            {d&&draft&&<section>
                <h3>Review · {label[draft.body.action]}</h3>
                <p>{draft.review.origin} → {draft.review.destination}</p>
                <p><strong>{draft.review.name} · {qty(draft.review.amount)} {draft.review.unit}</strong>{money(draft.review.cost)}</p>
                <p>Stock here after confirmation <strong>{qty(draft.review.before)} → {qty(draft.review.after)} {draft.review.unit}</strong></p>
                {draft.body.note&&<p>{draft.body.note}</p>}
                <p>{draft.body.action==="dispatch"?"Dispatch deducts stock here. The destination must confirm receipt.":draft.body.action==="receive"?
                    "Confirm only after the full quantity arrives.":"Confirm only if all goods are back at this outlet. The destination will no longer be able to receive them."}</p>
                <div className={s.head}><button disabled={busy} onClick={()=>{setDraft(null);warn("");}}>Go back</button>
                    <button className={s.run} disabled={busy} onClick={()=>run(0,draft.body,true)}>Confirm · {label[draft.body.action]}</button></div>
            </section>}
            {d&&!draft&&<>
                {d.owner?<><h3>Dispatch stock</h3>
                <small>Set opening stock at both outlets first. If the destination is empty, enter zero there.</small>
                {!d.outlets.length?<p>No other active outlet available.</p>:!d.choices.length?<p>No positive stock to send.</p>:
                <form onSubmit={e=>{e.preventDefault();if(item)void run(0,{action:"dispatch",key:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join(""),id,target,amount,version:item.version,note});}}>
                    <label style={{maxWidth:"100%"}}>Send to<select style={select} required value={target} onChange={e=>choose(e.target.value)}>
                        <option value="">Choose outlet</option>{d.outlets.map(x=><option key={x._id} value={x._id}>{x.name} · {x.city}</option>)}</select></label>
                    <label style={{maxWidth:"100%"}}>Ingredient<select style={select} required value={id} onChange={e=>{pick(e.target.value);enter("");}}>
                        <option value="">Choose ingredient</option>{d.choices.map(x=><option key={x.id} value={x.id}>{x.name} · {qty(x.balance)} {x.unit}</option>)}</select></label>
                    <label>Quantity {item?.unit}<input inputMode="decimal" required value={amount} onChange={e=>enter(e.target.value)}/></label>
                    <label>Note (optional)<input value={note} maxLength={160} onChange={e=>write(e.target.value)}/></label>
                    <button className={s.run} disabled={busy}>Review dispatch</button>
                </form>}</>:<p>Only owners can dispatch, receive or return stock.</p>}
                <div className={s.head}><h3>Transfer history</h3><button disabled={busy} onClick={()=>run()}>Refresh &amp; clear draft</button></div>
                {!d.rows.length&&<p>No transfers here yet.</p>}
                {d.rows.map(x=>{
                    const key=x._id.split(":").pop()!,out=x.source===outletId;
                    return <section key={key} style={{padding:14,background:"white",borderRadius:12,marginTop:10}}>
                        <p><strong>#{key.slice(0,8)} · {out?"Outgoing":"Incoming"} · {x.state}</strong>{time(x.at)}</p>
                        <p>{x.origin} → {x.destination}</p>
                        <p><strong>{x.name} · {qty(x.amount)} {x.unit}</strong>{money(x.cost)}</p>
                        {x.note&&<p>{x.note}</p>}
                        {x.closedAt&&<small>{x.state} · {time(x.closedAt)}</small>}
                        {d.owner&&x.state==="In transit"&&<button disabled={busy} className={out?undefined:s.run}
                            onClick={()=>run(0,{key,action:out?"return":"receive"})}>{out?"Review return":"Review receipt"}</button>}
                    </section>;
                })}
                {(d.page>0||d.more)&&<p><button disabled={!d.page||busy} onClick={()=>run(d.page-1)}>Previous</button>
                    Page {d.page+1}<button disabled={!d.more||busy} onClick={()=>run(d.page+1)}>Next</button></p>}
            </>}
        </dialog>
    </>;
}
