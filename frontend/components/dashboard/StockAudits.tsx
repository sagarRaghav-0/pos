"use client";
import {useRef,useState} from "react";
import {useAuth} from "@clerk/nextjs";
import s from "./SalesReports.module.css";
type Item={id:string;unit:string;balance:number;name:string;version:number};
type Row={ingredientId:string;unit:string;name:string;before:number;after:number;delta:number;changePaise:number|null};
type RecordData={_id:string;at:string;by:string;reason:string;lines:Row[];shortage:number;surplus:number;matched:number;unknown:number;known:number};
type Data={outletId:string;owner:boolean;choices:Item[];history:RecordData[];more:boolean;page:number};
type Payload={key:string;reason:string;lines:{id:string;version:number;count:string}[]};
const qty=(v:number)=>(v/1000).toLocaleString("en-IN");
const cash=(v:number|null)=>v===null?"Unpriced":(v/100).toLocaleString("en-IN",{style:"currency",currency:"INR",signDisplay:"exceptZero"});
const ref=(r:RecordData)=>r._id.slice(-32,-24);
function Results({record:r}:{record:RecordData}){
    return <>
        <p>{r.reason}</p>
        <div className={s.cards}>
            <div>Known value change<strong>{cash(r.known)}</strong></div>
            <div>Shortages<strong>{r.shortage}</strong></div>
            <div>Surpluses<strong>{r.surplus}</strong></div>
            <div>Matched<strong>{r.matched}</strong></div>
        </div>
        {r.unknown>0&&<p role="alert">Partial value · {r.unknown} changes have no unit cost. Quantities will still be recorded.</p>}
        <div className={s.scroll}><table><thead><tr>
            {["Ingredient","Unit","System","Count","Difference","Value change"].map(h=><th key={h}>{h}</th>)}
        </tr></thead><tbody>{r.lines.map(x=><tr key={x.ingredientId}>
            <td>{x.name}</td><td>{x.unit}</td><td>{qty(x.before)}</td><td>{qty(x.after)}</td>
            <td style={{color:x.delta<0?"#aa1818":x.delta>0?"#296037":"inherit"}}>{x.delta>0?"+":""}{qty(x.delta)}</td>
            <td>{cash(x.changePaise)}</td></tr>)}</tbody></table></div>
    </>;
}
export default function StockAudits({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null),lock=useRef(false);
    const [data,show]=useState<Data|null>(null),[busy,setBusy]=useState(false);
    const [error,warn]=useState(""),[notice,tell]=useState("");
    const [counts,edit]=useState<Record<string,string>>({}),[reason,note]=useState("");
    const [draft,review]=useState<{body:Payload;record:RecordData}|null>(null);
    const d=data?.outletId===outletId?data:null;
    const lines=(d?.choices??[]).filter(x=>counts[x.id]?.trim()).map(x=>({id:x.id,version:x.version,count:counts[x.id].trim()}));
    async function request(path:string,body?:Payload){
        const token=await getToken();
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!token||!base)throw Error("Check your session and API settings.");
        const response=await fetch(base+"/api/outlets/"+outletId+"/pos/audits"+path,{
            method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
            body:body?JSON.stringify(body):undefined,cache:"no-store",signal:AbortSignal.timeout(30000)
        });
        const result=await response.json();
        if(!response.ok||result?.outletId!==outletId)throw Error(result?.message||"Could not verify outlet.");
        return result;
    }
    async function run(action:"load"|"preview"|"save"|"page",page=0){
        if(lock.current)return;
        lock.current=true;setBusy(true);warn("");tell("");
        try{
            if(action==="preview"){
                const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
                const body={key,reason,lines};
                const {result}=await request("/preview",body);
                review({body,record:result});modal.current?.scrollTo(0,0);return;
            }
            if(action==="save"&&draft){
                const r=await request("/confirm",draft.body);
                if(!r.result?.saved)throw Error("Check audit history.");
                tell("Saved audit #"+draft.body.key.slice(0,8));
            }
            if(action!=="page"){show(null);edit({});note("");review(null);}
            const fresh:Data=await request("?page="+page);
            if(action==="page"&&d)show({...d,history:fresh.history,page:fresh.page,more:fresh.more});
            else show(fresh);
        }catch(e){warn((e instanceof Error?e.message:"Unable to connect.")+(action==="save"?" Check history before creating another audit.":""));}
        finally{setBusy(false);lock.current=false;}
    }
    return <>
        <button type="button" onClick={()=>{modal.current?.showModal();void run("load");}}>Stock audits</button>
        <dialog className={s.box} aria-label="Stock audits" ref={modal} onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Stock audits</h2><small>{outletName} · IST</small></div>
                <button disabled={busy} onClick={()=>modal.current?.close()}>Close</button></div>
            {busy&&<p role="status">Checking inventory…</p>}
            {notice&&<p role="status">{notice}</p>}
            {error&&<p role="alert">{error}<button disabled={busy} onClick={()=>run("load")}>Refresh &amp; clear draft</button></p>}
            {d&&draft&&<>
                <h3>Review audit #{ref(draft.record)} · {draft.record.lines.length} of {d.choices.length} ingredients</h3>
                <Results record={draft.record}/>
                <p>Confirming saves the audit and replaces the counted balances. Differences appear as physical counts. Skipped ingredients stay unchanged.</p>
                <div className={s.head}><button disabled={busy} onClick={()=>{review(null);warn("");}}>Go back</button>
                    <button disabled={busy} className={s.run} onClick={()=>run("save")}>Confirm audit</button></div>
            </>}
            {d&&!draft&&<>
                {d.owner&&d.choices.length>0?<section>
                    <h3>Count stock on hand</h3>
                    <p>Enter the full quantity present. Leave a field blank to skip it. Zero records an empty balance.</p>
                    <small>Count up to 50 active ingredients with opening stock. Use whole pieces or up to three decimals for g and ml.</small>
                    <div className={s.scroll}><table><thead><tr><th>Ingredient</th><th>System</th><th>Physical count</th></tr></thead>
                    <tbody>{d.choices.map(x=><tr key={x.id}><td>{x.name} · {x.unit}</td><td>{qty(x.balance)}</td>
                        <td><input style={{width:"9rem",marginLeft:"auto",textAlign:"right"}} disabled={busy} aria-label={x.name+" count in "+x.unit}
                            inputMode={x.unit==="pcs"?"numeric":"decimal"} placeholder="Skip" value={counts[x.id]??""}
                            onChange={e=>edit({...counts,[x.id]:e.target.value})}/></td></tr>)}</tbody></table></div>
                    <label>Reason<input style={{width:"100%"}} disabled={busy} maxLength={180} value={reason} placeholder="Evening stock check" onChange={e=>note(e.target.value)}/></label>
                    <p>{lines.length} counted · {d.choices.length-lines.length} skipped
                        <button className={s.run} disabled={busy||!lines.length||lines.length>50||reason.replace(/\s/g,"").length<3} onClick={()=>run("preview")}>Review audit</button></p>
                </section>:<p>{d.owner?"Set opening stock for an active ingredient first.":"Owners can record counts. Managers can view history."}</p>}
                <div className={s.head}><h3>Audit history</h3><button disabled={busy} onClick={()=>run("load")}>Refresh &amp; clear draft</button></div>
                {!d.history.length&&<p>No audits here yet.</p>}
                {d.history.map(r=><details key={r._id} style={{background:"white",padding:14,borderRadius:12,marginTop:10}}>
                    <summary style={{cursor:"pointer"}}>#{ref(r)} · {new Date(r.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} · {r.lines.length} counted · {r.unknown?"Partial ":""}{cash(r.known)}</summary>
                    <small>Recorded by {r.by}</small><Results record={r}/>
                </details>)}
                {(d.page>0||d.more)&&<p><button disabled={busy||!d.page} onClick={()=>run("page",d.page-1)}>Previous</button>
                    Page {d.page+1}<button disabled={busy||!d.more} onClick={()=>run("page",d.page+1)}>Next</button></p>}
            </>}
        </dialog>
    </>;
}
