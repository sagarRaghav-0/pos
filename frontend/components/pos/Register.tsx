"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Payments.module.css";
import r from "./Register.module.css";
type Shift={opened:string;by:string;opening:number;cash:number;refunds:number;in:number;expense:number;drop:number;supplierIn:number;supplierOut:number;
    moves:{kind:string;note:string;amount:number;at:string;by:string}[];expected:number;variance:number|null;
    actual?:number;closed?:string;closedBy?:string;note?:string};
type Data={rev:number;manager:boolean;canEdit:boolean;active:Shift|null;history:Shift[]};
const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const money=(v:number)=>"₹"+(v/100).toFixed(2);
const stamp=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
const labels:Record<string,string>={supplierIn:"Supplier reversal",supplierOut:"Supplier payment",open:"Open shift",in:"Cash in",expense:"Expense",drop:"Cash drop",close:"Close shift"};
function difference(v:number){return v===0?"Balanced":(v<0?"Short by ":"Over by ")+money(Math.abs(v))}
function Breakdown({x}:{x:Shift}){
    return <section className={r.summary}>
        <small>Opened {stamp(x.opened)} · {x.by}</small>
        <dl>{Object.entries({"Opening float":x.opening,"Cash sales received":x.cash,"Cash refunds":-x.refunds,
            "Cash in":x.in,Expenses:-x.expense,"Cash drops":-x.drop,"Supplier payments":-x.supplierOut,"Supplier reversals":x.supplierIn,"Expected cash":x.expected}).map(([k,v])=>
            <div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}</dl>
        {x.closed&&<><strong>Counted {money(x.actual!)} · {difference(x.variance!)}</strong>
            <small>Closed by {x.closedBy} · {x.note}</small></>}
        {!!x.moves.length&&<details><summary>Register entries ({x.moves.length})</summary>
            {x.moves.map((m,i)=><p key={i}>{labels[m.kind]} · {money(m.amount)} · {m.note}<small>{stamp(m.at)} · {m.by}</small></p>)}</details>}
    </section>
}
export default function Register({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth(),dialog=useRef<HTMLDialogElement>(null),lock=useRef(false);
    const [data,setData]=useState<Data|null>(null),[day,setDay]=useState(today),[busy,setBusy]=useState(false);
    const [error,setError]=useState(""),[kind,setKind]=useState(""),[raw,setRaw]=useState(""),[note,setNote]=useState("");
    const [review,setReview]=useState(false),[message,setMessage]=useState("");
    function reset(k=""){setKind(k);setReview(false);setRaw("");setNote("");setMessage("");setError("")}
    const amount=/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN;
    const active=data?.active,expected=active?.expected??0;
    const needNote=kind==="close"?amount!==expected:kind!=="open";
    const valid=Number.isSafeInteger(amount)&&(!needNote||note.trim().length>=3)&&
        (kind==="close"||kind==="open"||amount>0)&&(!["drop","expense"].includes(kind)||amount<=expected);
    async function load(date:string,save=false){
        if(lock.current)return;
        lock.current=true;setBusy(true);setError("");setMessage("");setDay(date);
        let saved=false;
        try{
            const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!base||!token)throw Error("Sign in again and check your API settings.");
            async function send(body?:object){
                const response=await fetch(base+"/api/outlets/"+outletId+"/pos/register?day="+date,{
                    method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                    body:body?JSON.stringify(body):undefined,cache:"no-store"});
                const value=await response.json();
                if(!response.ok||value.outletId!==outletId)throw Error(value.message||"Register unavailable.");
                return value;
            }
            if(save&&data&&review&&valid){
                await send({kind,amount,note,rev:data.rev});saved=true;
            }
            const next:Data=await send();
            setData(next);reset();
            if(saved)setMessage(labels[kind]+" saved · "+money(amount));
        }catch(e){
            setData(null);setReview(false);
            setError((saved?"Saved. Reload failed. ":"")+(e instanceof Error?e.message:"Unable to connect.")+" Refresh before trying again.");
        }finally{lock.current=false;setBusy(false)}
    }
    const history=data?.history??[];
    const sum=(k:"expected"|"actual"|"variance"|"cash"|"refunds"|"expense"|"in"|"drop"|"supplierOut"|"supplierIn")=>history.reduce((v,x)=>v+(x[k]??0),0);
    return <>
        <button className={s.launch} type="button" onClick={()=>{reset();setData(null);dialog.current?.showModal();void load(today())}}>Cash register</button>
        <dialog ref={dialog} className={s.box+" "+r.panel} aria-label="Cash register" onCancel={e=>{if(busy)e.preventDefault()}}>
            <header><div><h2 className="font-anton text-2xl">Cash register</h2><small>{outletName} · IST</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></header>
            {error&&<p role="alert">{error}</p>}
            {message&&<p role="status">{message}</p>}
            {busy&&<p role="status">Updating register…</p>}
            {!kind||!data?<button disabled={busy} onClick={()=>load(day)}>Refresh</button>:null}
            {data&&<>
                {!data.canEdit?<p>Another cashier has the drawer open. Cash activity counts toward their shift.</p>:
                    active?<><h3>Active shift</h3><Breakdown x={active}/></>:<p>No open shift. Cash payments and refunds made while closed stay outside shift reports. Open before taking cash.</p>}
                {data.canEdit&&!kind&&<nav>{(active?["in","expense","drop","close"]:["open"]).map(k=>
                    <button key={k} disabled={busy} onClick={()=>reset(k)}>{labels[k]}</button>)}</nav>}
                {kind?<fieldset disabled={busy} className={r.summary}><h3>{labels[kind]}</h3>
                    {!review?<><label>{kind==="close"?"Counted cash":kind==="open"?"Opening cash":"Amount"} (₹)
                        <input inputMode="decimal" placeholder="0.00" value={raw} onChange={e=>setRaw(e.target.value)}/></label>
                        {kind!=="open"&&<label>Reason {needNote?"(minimum 3 characters)":"(optional)"}
                            <input value={note} maxLength={160} onChange={e=>setNote(e.target.value)}/></label>}
                        {["drop","expense"].includes(kind)&&amount>expected&&<p>Amount exceeds expected cash.</p>}
                    </>:<p>{money(amount)} · {note||"No note"}</p>}
                    {Number.isSafeInteger(amount)&&<strong>{kind==="close"?difference(amount-expected):
                        "Expected after entry "+money(expected+(["drop","expense"].includes(kind)?-amount:amount))}</strong>}
                    <button className={s.primary} disabled={!valid} onClick={()=>review?void load(today(),true):setReview(true)}>
                        {review?"Confirm · "+labels[kind]:"Review"}</button>
                    <button onClick={()=>review?setReview(false):reset()}>{review?"Back":"Cancel"}</button>
                </fieldset>:<>
                    <h3>{data.manager?"Daily closing report":"My closing report"}</h3>
                    <label>Closed on (IST)<input type="date" value={day} disabled={busy} onChange={e=>{if(e.target.value)void load(e.target.value)}}/></label>
                    {!history.length?<small>No closed shifts on this date.</small>:<>
                        <p>{history.length} closed · {difference(sum("variance"))}</p>
                        <small>Cash received {money(sum("cash"))} · Refunds {money(sum("refunds"))} · Cash in {money(sum("in"))} · Expenses {money(sum("expense"))} · Drops {money(sum("drop"))} · Supplier payments {money(sum("supplierOut"))} · Reversals {money(sum("supplierIn"))}</small>
                        <small>Sum of shift counts {money(sum("actual"))} · Expected {money(sum("expected"))}. Includes each opening float.</small>
                        {history.map((x,i)=><details key={day+i}><summary>{stamp(x.closed!)} · {money(x.actual!)} · {difference(x.variance!)}</summary>
                            <Breakdown x={x}/></details>)}</>}
                </>}
                <small>All staff share one outlet drawer. Cash sales and recorded cash refunds update it automatically. Review drawer expenses in Dashboard → Expenses & profit before including them in operating costs. A cash drop removes money for safekeeping.</small>
            </>}
        </dialog>
    </>
}
