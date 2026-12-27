"use client";
import {useReducer,useRef,useState} from "react";
import {fresh,practice,compare,sample,parsePracticeAmount,formatPractice as money} from "./paymentPractice";
import s from "./Payments.module.css";
import t from "./PaymentDemo.module.css";

export default function PaymentDemo(){
    const ref=useRef<HTMLDialogElement>(null);
    const [x,dispatch]=useReducer(practice,fresh());
    const [raw,fill]=useState(""),[confirm,ask]=useState(false);
    const {stage,revision}=x,amount=parsePracticeAmount(raw),left=x.paid-x.returned;
    const report=compare(x),behind=x.returned!==x.statementReturn;
    function clear(){fill("");ask(false)}
    return <>
        <button type="button" className={s.launch+" "+t.launch} onClick={()=>ref.current?.showModal()}>Payment practice</button>
        <dialog ref={ref} onClose={clear} aria-labelledby="practice-title" className={s.box+" "+t.panel}>
            <header><div><small>TRAINING ONLY</small><h2 id="practice-title" className="font-anton text-2xl">Payment practice</h2></div>
                <button onClick={()=>ref.current?.close()}>Close</button></header>
            <p>No real money moves. This sample clears on reload or outlet change.</p>
            <section className={t.bill}>
                <div>Sample bill · DEMO-01 <b>{stage}</b></div>
                <div>Two sample pizzas <span>₹303.00</span></div>
                <div>Tax included in total <span>₹15.15</span></div>
                <div><strong>Bill total</strong><strong>{money(sample)}</strong></div>
            </section>
            <p role="status">{x.message}</p>
            {(stage==="Ready"||stage==="Failed")&&<button className={s.primary} onClick={()=>dispatch({kind:"start",revision})}>
                {stage==="Ready"?"Start practice payment":"Retry practice payment"}</button>}
            {stage==="Pending"&&<>
                <h3>Simulated response · {x.statement}</h3>
                {x.statement==="Pending"&&<nav>{(["Pending","Failed","Paid"] as const).map(value=>
                    <button key={value} onClick={()=>dispatch({kind:"result",value,revision})}>{value}</button>)}</nav>}
                <button className={s.primary} onClick={()=>dispatch({kind:"check",revision})}>Check status</button>
            </>}
            {!!x.paid&&!confirm&&<button onClick={()=>dispatch({kind:"result",value:"Paid",revision})}>Replay success</button>}
            {left>0&&!behind&&<section className={t.card}>
                <h3>Practice refund · {money(left)} available</h3>
                {confirm?<><p>Simulate returning {money(amount)}? Remaining balance {money(left-amount)}.</p>
                    <button onClick={()=>ask(false)}>Back</button>
                    <button className={s.primary} onClick={()=>{dispatch({kind:"refund",amount,revision});clear()}}>Confirm practice refund</button></>:
                    <><label>Amount (₹)<input inputMode="decimal" value={raw} placeholder="50.00" onChange={e=>fill(e.target.value)}/></label>
                    {raw&&(!amount||amount>left)&&<small role="alert">Enter ₹0.01 to {money(left)} with up to two decimals.</small>}
                    <nav><button onClick={()=>fill((left/100).toFixed(2))}>Full balance</button>
                    <button disabled={!amount||amount>left} onClick={()=>ask(true)}>Review refund</button></nav></>}
            </section>}
            <section className={t.card}>
                <h3>Reconciliation · {report.status}</h3>
                <div>Recorded payments <span>{money(x.paid)}</span></div>
                <div>Refunded <span>{money(x.returned)}</span></div>
                <div>Practice POS net <b>{money(report.record)}</b></div>
                <div>Test statement net <b>{money(report.statement)}</b></div>
                <div>Statement minus POS <b>{money(report.difference)}</b></div>
                {!!x.returned&&!confirm&&<button onClick={()=>dispatch({kind:behind?"sync":"delay",revision})}>
                    {behind?"Sync test statement":"Simulate delayed refund"}</button>}
            </section>
            <details><summary>Recent activity ({x.log.length})</summary>
                <ol>{x.log.map((line,i)=><li key={i}>{line}</li>)}</ol></details>
            <button onClick={()=>{dispatch({kind:"reset",revision});clear()}}>Reset practice</button>
        </dialog>
    </>
}
