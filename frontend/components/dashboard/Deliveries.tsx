"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Expenses.module.css";
type Staff={_id:string;name:string;role:string};
type Entry={id:string;name:string;stage:string;note:string;at:string;by:string};
type Row={_id:string;createdAt:string;status:string;payment:string;name:string;phone:string;address:string;total:number;dispatch?:Entry & {version:number;history:Entry[]}};
const stamp=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
const short=(v:string)=>"#"+v.slice(0,8).toUpperCase();
const stage=(r:Row)=>r.status==="CANCELLED"?"Cancelled":r.dispatch?.stage??"Unassigned";
const active=(r:Row)=>!["Delivered","Cancelled"].includes(stage(r));
function Ticket({row:r,staff,save}:{row:Row;staff:Staff[];save:(v:object)=>void}){
    const [employee,pick]=useState(""),[note,edit]=useState("");
    const current=stage(r);
    const eligible=staff.some(person=>person._id===r.dispatch?.id);
    function act(op:string){
        if((op==="complete"||op==="fail")&&!window.confirm((op==="complete"?"Confirm delivery":"Record failed delivery")+" for "+short(r._id)+"? Payment stays unchanged."))return;
        save({op,id:r._id,version:r.dispatch?.version??0,note,employee});
    }
    return <article className={s.card}>
        <div className={s.line}><b>{short(r._id)} · {current}</b><strong>₹{(r.total/100).toFixed(2)} · {r.payment}</strong></div>
        <small>{stamp(r.createdAt)} IST · Kitchen {r.status} · {r.dispatch?.name||"No driver"}</small>
        <p><b>{r.name}</b> · {r.phone}<br/>{r.address}</p>
        {active(r)&&<>
            {current!=="Out for delivery"&&<div className={s.actions}>
                <label>Delivery staff<select value={employee} onChange={e=>pick(e.target.value)}>
                    <option value="">Choose employee</option>
                    {staff.map(x=><option key={x._id} value={x._id}>{x.name} · {x.role} · {x._id.slice(-4)}</option>)}
                </select></label>
                <button className={s.save} disabled={!employee||(current==="Assigned"&&employee===r.dispatch?.id)} onClick={()=>act("assign")}>{r.dispatch?"Reassign":"Assign"}</button>
            </div>}
            <label>Note · required for failure<input maxLength={240} value={note} onChange={e=>edit(e.target.value)}/></label>
            {current==="Assigned"&&!eligible&&<p role="alert">Reassign to an active delivery employee before dispatch.</p>}
            {current==="Assigned"&&eligible&&(r.status==="HANDED_OFF"?<button className={s.save} onClick={()=>act("send")}>Out for delivery</button>:<small>Complete handoff in Kitchen, then refresh here.</small>)}
            {current==="Out for delivery"&&<div className={s.actions}><button className={s.save} onClick={()=>act("complete")}>Mark delivered</button>
                <button disabled={!note.trim()} onClick={()=>act("fail")}>Delivery failed</button></div>}
        </>}
        {r.dispatch&&<details><summary>Delivery history ({r.dispatch.history.length})</summary>
            {r.dispatch.history.map((e,i)=><p key={i}>{stamp(e.at)} · {e.stage} · {e.name} · {e.note}<small>Recorded by {e.by}</small></p>)}</details>}
    </article>;
}
export default function Deliveries({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null),pending=useRef(false);
    const [rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[staff,setStaff]=useState<Staff[]>([]);
    const [status,filter]=useState("Active"),[query,search]=useState("");
    const [message,tell]=useState(""),[error,warn]=useState(""),[page,go]=useState(0);
    async function run(body?:object){
        if(pending.current)return;
        pending.current=true;setBusy(true);tell("");warn("");
        try{
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,""),token=await getToken();
            if(!base||!token)throw Error("Sign in and check the server URL.");
            async function send(payload:object){
                const response=await fetch(base+"/api/outlets/"+outletId+"/pos/deliveries",{method:"POST",cache:"no-store",signal:AbortSignal.timeout(25000),
                    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
                const result=await response.json();
                if(!response.ok||result.outletId!==outletId)throw Error(result.message||"Unable to check outlet access.");
                return result;
            }
            if(body){
                const result=await send(body);
                tell("Saved "+short(result.id)+".");filter("Active");
            }
            const result=await send({op:"list"});
            if(!Array.isArray(result.rows))throw Error("Unable to read records.");
            setStaff(result.staff);setRows(result.rows);go(0);
        }catch(e){
            setRows([]);warn((e instanceof Error?e.message:"Could not verify the result.")+" Refresh and check records before resubmitting.");
        }finally{
            pending.current=false;setBusy(false);dialog.current?.scrollTo({top:0});
        }
    }
    const q=query.trim().replace(/^#/,"").toLowerCase();
    const selected=rows.filter(r=>(status==="Active"?active(r):stage(r)===status)&&
        [r._id,r.name,r.phone,r.dispatch?.name].some(v=>v?.toLowerCase().includes(q)));
    return <>
        <button type="button" onClick={()=>{filter("Active");search("");setRows([]);dialog.current?.showModal();void run();}}>Deliveries</button>
        <dialog ref={dialog} className={s.box} aria-label="Deliveries" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.line}><div><h2>Deliveries</h2><small>{outletName} · Home delivery · IST</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            <p>Kitchen handoff releases the order for dispatch. Record payments separately in POS / Billing.</p>
            {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
            <fieldset disabled={busy}>
                <div className={s.grid}>{["Unassigned","Assigned","Out for delivery"].map(v=><div key={v}><small>{v}</small><strong>{rows.filter(r=>stage(r)===v).length}</strong></div>)}</div>
                <div className={s.actions}>
                    <label>Show<select value={status} onChange={e=>{filter(e.target.value);go(0);}}>
                        {["Active","Unassigned","Assigned","Out for delivery","Failed","Delivered","Cancelled"].map(v=><option key={v}>{v}</option>)}
                    </select></label>
                    <label>Search<input type="search" placeholder="Order, phone or name" value={query} onChange={e=>{search(e.target.value);go(0);}}/></label>
                    <button onClick={()=>void run()}>{busy?"Loading…":"Refresh"}</button>
                </div>
                <small>Closed orders show the last 30 days of dispatch activity.</small>
                {!staff.length&&!busy&&!error&&<p>Go to Dashboard → Employees and assign the Delivery role to an active employee. No login required.</p>}
                {!selected.length&&!busy&&!error&&<p>No matching deliveries.</p>}
                {selected.slice(page*10,page*10+10).map(r=><Ticket key={r._id+"-"+(r.dispatch?.version??0)} row={r} staff={staff} save={run}/>)}
                {selected.length>10&&<div className={s.line}><button disabled={!page} onClick={()=>go(page-1)}>Previous</button>{page+1} / {Math.ceil(selected.length/10)}<button disabled={(page+1)*10>=selected.length} onClick={()=>go(page+1)}>Next</button></div>}
            </fieldset>
        </dialog>
    </>;
}
