"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import {staffApi} from "../../lib/staffApi";
import s from "./Employees.module.css";

const roles={SERVING:"Serving",DELIVERY:"Delivery",KITCHEN:"Kitchen",CASHIER:"Cashier",MANAGER:"Manager"};
type Staff={linked?:boolean,duty?:string,id:string,name:string,role:keyof typeof roles,phone?:string,isActive:boolean,revision?:number};
type Directory={owner:boolean,rows:Staff[]};
type Log={at:string,label:string};
type History={changes:Log[],events:Log[]};
const blank:Staff={id:"",name:"",role:"KITCHEN",phone:"",isActive:true};
function Timeline({title,items}:{title:string,items:Log[]}){
    return <section><h3>{title}</h3>{!items.length&&<p>No entries here yet.</p>}
        {items.map((e,i)=><div className={s.row} key={i}><b>{e.label}</b><small>{new Date(e.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small></div>)}</section>
}
export default function Employees({outletId,outletName}:{outletId:string,outletName:string}){
    const dialog=useRef<HTMLDialogElement>(null);
    const {getToken}=useAuth();
    const [data,setData]=useState<Directory>();
    const [draft,setDraft]=useState<Staff>(blank);
    const [link,setLink]=useState(false);
    const [code,setCode]=useState("");
    const [history,setHistory]=useState<History>();
    const [view,setView]=useState<"list"|"edit"|"review"|"history">("list");
    const [query,setQuery]=useState("");
    const [error,setError]=useState("");
    const [busy,setBusy]=useState(false);
    const path="outlets/"+outletId+"/pos/employees";
    async function run(task:()=>Promise<void>){
        if(busy)return;
        setBusy(true);setError("");
        try{await task()}catch(e){setError(e instanceof Error?e.message:"Could not complete request.")}
        finally{setBusy(false)}
    }
    async function load(){
        setView("list");setData(undefined);setCode("");setDraft(blank);setQuery("");setHistory(undefined);
        setData(await staffApi<Directory>(await getToken(),path));
    }
    function edit(person:Staff){
        setError("");setCode("");setLink(false);setDraft(person);setView("edit");
    }
    async function save(){
        const {name,role,phone,id,isActive,revision}=draft;
        await staffApi(await getToken(),path+(id?"/"+id:""),id?"PATCH":"POST",
            {name,role,phone:phone||"",duty:draft.duty||"",...(id?{isActive,revision}:{}),...(link?{code}:{})});
        await load();
    }
    const rows=data?.rows.filter(e=>(e.name+" "+(e.phone||"")+" "+(e.duty||"")+" "+e.role+" "+(e.isActive?"active":"disabled")).toLowerCase().includes(query.trim().toLowerCase()))||[];
    return <>
        <button type="button" onClick={()=>{dialog.current?.showModal();void run(load)}}>Employees</button>
        <dialog ref={dialog} className={s.box} onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{setData(undefined);setDraft(blank);setHistory(undefined);setCode("")}}>
            <div className={s.head}><div><h2>Employees</h2><small>{outletName} · Staff directory</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            {error&&<p role="alert" className={s.alert}>{error}</p>}
            {busy&&<p role="status">Please wait…</p>}
            <fieldset disabled={busy}>
            {view==="list"?<>
                <div className={s.head}>
                    <input type="search" aria-label="Search staff" placeholder="Name, role or duty" value={query} onChange={e=>setQuery(e.target.value)}/>
                    <button onClick={()=>run(load)}>Refresh</button>
                    {data?.owner&&<button className={s.primary} onClick={()=>edit(blank)}>+ Add employee</button>}
                </div>
                {data&&<p>{data.rows.filter(e=>e.isActive).length} active · {data.rows.length} assigned {data.owner?"· Switch outlets to manage another branch.":"· Read only"}</p>}
                {data&&!rows.length&&<p>No employees found.</p>}
                {rows.map(e=><div className={s.row} key={e.id}>
                    <div><b>{e.name}</b><small>{roles[e.role]} · {e.isActive?"Active":"Inactive"} {e.phone&&" · "+e.phone}</small><small>{e.duty||"No work assigned"} · {e.linked?"Login linked":"No login"}</small></div>
                    {data?.owner&&<div className={s.actions}>
                        <button onClick={()=>run(async()=>{
                            const logs=await staffApi<History>(await getToken(),path+"/"+e.id+"/activity");
                            setDraft(e);setHistory(logs);setView("history");
                        })}>Activity</button>
                        <button onClick={()=>edit(e)}>Edit employee</button>
                    </div>}
                </div>)}
            </>:<>
                <button onClick={()=>run(load)}>← Directory</button>
                {view==="history"&&history?<><h3>{draft.name}</h3><Timeline title="Access and profile changes" items={history.changes}/>
                    <Timeline title="Recent order activity" items={history.events}/><p>Up to 50 changes and 50 actions from the last 50 matching orders at this outlet.</p></>:
                view==="review"?<>
                    <h3>Review {draft.id?"changes":"assignment"}</h3>
                    <p>{draft.name} · {draft.phone||"No phone"} · {outletName}</p>
                    <p><b>{roles[draft.role]} · {draft.isActive?"Active":"Inactive"}</b></p>
                    <p>{draft.duty||"No work assigned"}</p>
                    <p>{draft.isActive?(link||draft.linked?"Login access for this role at this outlet only.":"Directory only · No login access."):"This employee will lose access to this outlet on their next protected request."}</p>
                    <div className={s.actions}><button onClick={()=>{setError("");setView("edit")}}>Go back</button>
                    <button className={s.primary} onClick={()=>run(save)}>Confirm {draft.isActive?"assignment":"deactivation"}</button></div>
                </>:<form onSubmit={e=>{e.preventDefault();setDraft({...draft,duty:draft.duty?.replace(/\t+/g," ").trim()});setView("review")}}>
                    <h3>{draft.id?"Edit employee":"New employee"}</h3>
                    <p>You can assign work without a login.</p>
                    <label>Name<input required maxLength={80} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
                    <label>Phone (optional)<input type="tel" maxLength={16} value={draft.phone||""} onChange={e=>setDraft({...draft,phone:e.target.value})}/></label>
                    <label>Role<select value={draft.role} onChange={e=>setDraft({...draft,role:e.target.value as Staff["role"]})}>
                        {Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
                    <label>Work assignment (optional)<input maxLength={120} placeholder="Counter 1, tables 1–5 or delivery area" value={draft.duty||""} onChange={e=>setDraft({...draft,duty:e.target.value})}/></label>
                    {!draft.linked&&<label><input type="checkbox" checked={link} onChange={e=>{setLink(e.target.checked);setCode("")}}/> Link staff login (optional)</label>}
                    {link&&<><p>Ask the employee to sign in and choose Join as employee at /onboarding or open /staff-code. Verify their identity in person.</p>
                        <label>One-time staff code<input required autoComplete="off" maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX" value={code} onChange={e=>setCode(e.target.value)}/></label></>}
                    {(draft.linked||link)&&<p>Login permissions · {{SERVING:"View own duty",DELIVERY:"View own duty and assigned deliveries",KITCHEN:"Kitchen screen only",CASHIER:"Billing and kitchen",MANAGER:"Dashboard, billing and kitchen. Employee directory is read only."}[draft.role]}</p>}
                    {draft.id&&<label><input type="checkbox" checked={draft.isActive} onChange={e=>setDraft({...draft,isActive:e.target.checked})}/> Active at this outlet</label>}
                    <button className={s.primary}>Review employee</button>
                </form>}
            </>}
            </fieldset>
        </dialog>
    </>
}
