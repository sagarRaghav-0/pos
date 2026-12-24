"use client";
import {useState} from "react";
import s from "./OrderHistory.module.css";

const money=(n:number)=>"₹"+(n/100).toFixed(2);
export function parseRefund(value:string){
    if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(value))return 0;
    const [whole,fraction=""]=value.split(".");
    return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
export default function RefundForm({due,method,record}:{due:number;method:string;record:(n:number,note:string)=>void}){
    const [step,setStep]=useState(0);
    const [value,setValue]=useState("");
    const [note,setNote]=useState("");
    const [returned,setReturned]=useState(false);
    const n=parseRefund(value);
    const valid=n>0&&n<=due&&note.trim().length>=3;
    if(!step)return <button className={s.primary} onClick={()=>setStep(1)}>Record refund</button>;
    return <section className="my-3 rounded-xl border border-red-200 bg-white p-4">
        <strong>{step===1?"Record refund":"Review refund"} · {method}</strong>
        <p>Still due by {method} · {money(due)}</p>
        <small>This saves a record only. The POS cannot transfer money. Check prior returns before recording another.</small>
        {step===1?<><label>Amount returned (₹)<input inputMode="decimal" value={value} placeholder="0.00"
            onChange={e=>setValue(e.target.value)}/></label>
            {value&&(!n||n>due)&&<p role="alert">Enter a positive amount up to {money(due)} with at most two decimal places.</p>}
            <button onClick={()=>setValue((due/100).toFixed(2))}>Full balance</button>
            <label className="mt-3 block">Reason or reference<input value={note} maxLength={200} onChange={e=>setNote(e.target.value)}/></label>
            <button onClick={()=>{setValue("");setNote("");setStep(0);}}>Cancel</button>{" "}
            <button className={s.primary} disabled={!valid} onClick={()=>setStep(2)}>Review refund</button>
        </>:<>
            <p>Amount returned · <strong>{money(n)}</strong><br/>Remaining due · {money(due-n)} by {method}<br/>{note.trim()}</p>
            <label className="my-3 flex items-center gap-2"><input type="checkbox" style={{width:"auto",margin:0}}
                checked={returned} onChange={e=>setReturned(e.target.checked)}/>I already returned {money(n)} by {method}.</label>
            <button onClick={()=>{setReturned(false);setStep(1);}}>Go back</button>{" "}
            <button className={s.primary} disabled={!returned||!valid} onClick={()=>record(n,note.trim())}>Confirm refund record</button>
        </>}
    </section>;
}
