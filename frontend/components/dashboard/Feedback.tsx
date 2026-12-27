"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Expenses.module.css";

type Entry={at:string;by:string;status:string;note:string};
type Row={_id:string;orderId:string;createdAt:string;by:string;status:string;version:number;kind:string;category:string;rating:number|null;message:string;history:Entry[]};
const stamp=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
const short=(v:string)=>"#"+v.slice(0,8).toUpperCase();
const categories=["Food","Service","Delivery","Billing","Cleanliness","Other"];
const blank={kind:"Feedback",category:"Food",rating:"",ref:"",message:""};
function download(rows:Row[]){
    const table=[["Case","Created IST","Type","Category","Rating","Order ID","Message","Status","Recorded by","History IST"],
        ...rows.map(r=>[r._id,stamp(r.createdAt),r.kind,r.category,String(r.rating??""),r.orderId||"",r.message,r.status,r.by,
            r.history.map(e=>[stamp(e.at),e.by,e.status,e.note].join(" · ")).join("\n")])];
    const csv=table.map(row=>row.map(cell=>'"'+cell.replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="feedback.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function CaseDetails({row,update}:{row:Row;update:(x:object)=>void}){
    const [note,setNote]=useState("");
    const choices=row.status==="Resolved"?["Open"]:row.status==="Open"?["In progress","Resolved"]:["Open","Resolved"];
    return <details className={s.card}>
        <summary>{short(row._id)} · {row.category} · {row.status} · {row.rating?row.rating+"/5":"Unrated"} {row.orderId&&" · Order "+short(row.orderId)}
            <small>{stamp(row.createdAt)} IST · {row.message.slice(0,90)}{row.message.length>90?"…":""}</small></summary>
        <p style={{whiteSpace:"pre-wrap"}}>{row.message}</p>
        <small>Recorded by {row.by} · {row.orderId?"Order "+row.orderId:"No linked order"}</small>
        {row.history.map((e,i)=><article key={i} className={s.card}><b>{e.status}</b><p>{e.note}</p><small>{stamp(e.at)} IST · {e.by}</small></article>)}
        {row.kind==="Complaint"&&<>
            <label>Action taken or reason for reopening
                <textarea className="block w-full rounded-lg border bg-white p-3" maxLength={1000} rows={2} value={note} onChange={e=>setNote(e.target.value)}/>
            </label>
            <div className={s.actions}>{choices.map(status=><button key={status} disabled={note.trim().length<3}
                onClick={()=>update({op:"update",id:row._id,version:row.version,status,note})}>{status==="Open"?"Reopen":status==="Resolved"?"Resolve":"Start work"}</button>)}</div>
        </>}
    </details>;
}
export default function Feedback({outletId,outletName,owner}:{outletId:string;outletName:string;owner:boolean}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null),pending=useRef(false),id=useRef("");
    const [rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[adding,add]=useState(false);
    const [form,edit]=useState(blank),[status,filter]=useState("All"),[query,search]=useState(""),[category,pick]=useState("");
    const [message,tell]=useState(""),[error,warn]=useState(""),[page,go]=useState(0);
    function reset(){filter("All");search("");pick("");go(0);}
    async function run(body?:object){
        if(pending.current)return;
        pending.current=true;setBusy(true);tell("");warn("");
        try{
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,""),token=await getToken();
            if(!base||!token)throw Error("Sign in and check the server URL.");
            async function send(payload:object){
                const response=await fetch(base+"/api/outlets/"+outletId+"/pos/feedback",{method:"POST",cache:"no-store",signal:AbortSignal.timeout(25000),
                    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
                const result=await response.json();
                if(!response.ok||result.outletId!==outletId)throw Error(result.message||"Unable to check outlet access.");
                return result;
            }
            if(body){
                const result=await send(body);
                tell("Saved "+short(result.id)+".");edit(blank);id.current="";add(false);reset();
            }
            const result=await send({op:"list"});
            if(!Array.isArray(result.rows))throw Error("Unable to read records.");
            setRows(result.rows);go(0);
        }catch(e){
            setRows([]);warn((e instanceof Error?e.message:"Could not verify the result.")+" Refresh and check records before resubmitting.");
        }finally{
            pending.current=false;setBusy(false);dialog.current?.scrollTo({top:0});
        }
    }
    const selected=rows.filter(r=>(status==="All"||r.status===status)&&(category===""||r.category===category)&&
        [r._id,r.orderId,r.message,r.category,...r.history.map(h=>h.note)].join(" ").toLowerCase().includes(query.trim().replace(/^#/,"").toLowerCase()));
    const rated=rows.filter(r=>r.rating!=null),active=rows.filter(r=>r.status==="Open"||r.status==="In progress").length;
    return <>
        <button type="button" onClick={()=>{reset();add(false);setRows([]);dialog.current?.showModal();void run();}}>Feedback &amp; complaints</button>
        <dialog ref={dialog} className={s.box} aria-label="Feedback and complaints" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.line}><div><h2>Feedback &amp; complaints</h2><small>{outletName} · All dates · IST</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
            <fieldset disabled={busy}>
                <div className={s.actions}>
                    <button aria-pressed={!adding} onClick={()=>{add(false);void run();}}>Records</button>
                    <button aria-pressed={adding} onClick={()=>{add(true);tell("");warn("");}}>+ New entry</button>
                    <button onClick={()=>{add(false);void run();}}>Refresh</button>{busy&&<small>Working…</small>}
                </div>
                {adding?<form onSubmit={e=>{
                    e.preventDefault();
                    if(!crypto.randomUUID){warn("Open on HTTPS or localhost.");return;}
                    id.current ||= crypto.randomUUID();
                    void run({...form,op:"create",id:id.current,rating:form.rating?Number(form.rating):null});
                }}>
                    <div className={s.fields}>
                        <label>Entry type<select value={form.kind} onChange={e=>edit({...form,kind:e.target.value})}><option>Feedback</option><option>Complaint</option></select></label>
                        <label>Category<select value={form.category} onChange={e=>edit({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
                        <label>Rating<select value={form.rating} onChange={e=>edit({...form,rating:e.target.value})}><option value="">Unrated</option>{[5,4,3,2,1].map(v=><option key={v} value={v}>{v} / 5</option>)}</select></label>
                        <label>Order reference (optional)<input value={form.ref} placeholder="#1234ABCD" maxLength={40} onChange={e=>edit({...form,ref:e.target.value})}/></label>
                    </div>
                    <label>Customer comments<textarea className="block w-full rounded-lg border bg-white p-3" rows={4} required maxLength={1000} value={form.message} onChange={e=>edit({...form,message:e.target.value})}/></label>
                    <p>Keep personal and payment details out of notes. Recording a complaint does not cancel or refund the order.</p>
                    <div className={s.actions}><button className={s.save} disabled={form.message.trim().length<3}>Save {form.kind.toLowerCase()}</button>
                        <button type="button" onClick={()=>{edit(blank);id.current="";add(false);void run();}}>Discard draft</button></div>
                </form>:!error&&<>
                    <div className={s.grid}>
                        <div><small>Active complaints</small><strong>{active}</strong></div>
                        <div><small>Resolved</small><strong>{rows.filter(r=>r.status==="Resolved").length}</strong></div>
                        <div><small>Average · {rated.length} rated</small><strong>{rated.length?(rated.reduce((n,r)=>n+(r.rating??0),0)/rated.length).toFixed(1)+" / 5":"—"}</strong></div>
                    </div>
                    <div className={s.fields}>
                        <label>Case, order or text<input value={query} onChange={e=>{search(e.target.value);go(0);}}/></label>
                        <label>Category<select value={category} onChange={e=>{pick(e.target.value);go(0);}}><option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
                    </div>
                    <div className={s.actions}>{["All","Open","In progress","Resolved","Recorded"].map(v=><button key={v} aria-pressed={status===v} onClick={()=>{filter(v);go(0);}}>{v==="Recorded"?"Feedback":v}</button>)}</div>
                    <div className={s.line}><b>{selected.length} matching</b>{owner&&<button disabled={!selected.length} onClick={()=>download(selected)}>Export CSV</button>}</div>
                    {!rows.length&&!busy&&<p>No entries yet. Use New entry to record a rating or open a complaint.</p>}
                    {selected.slice(page*20,page*20+20).map(row=><CaseDetails key={row._id+":"+row.version} row={row} update={run}/>)}
                    {selected.length>20&&<div className={s.line}><button disabled={!page} onClick={()=>go(page-1)}>Previous</button>Page {page+1}<button disabled={(page+1)*20>=selected.length} onClick={()=>go(page+1)}>Next</button></div>}
                </>}
            </fieldset>
        </dialog>
    </>;
}
