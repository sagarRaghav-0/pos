"use client";
import {useState} from "react";
import s from "./Purchases.module.css";
type Event={kind:string;amount:number;method:string;due:string;note:string;by:string;at:string;reverses:number};
type Invoice={_id:string;invoice:string;supplier:string;supplierId:string;createdAt:string;total:number;paid:number|null;
    outstanding:number|null;state:string;due:string;version:number;settlement?:{entries:Event[]}};
export type Statement={today:string;invoices:Invoice[]};
type Vendor={_id:string;name:string;phone:string};
const methods=["Cash outside drawer","Cash drawer","UPI","Bank","Card"];
export const blankTerms={kind:"terms",method:"Cash outside drawer",amount:"",note:"",due:"",version:0};
const money=(n:number|null)=>n==null?"Unknown":"₹"+(n/100).toFixed(2);
const local=(t:string)=>new Date(t).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
const parse=(t:string)=>/^\d{1,8}(\.\d{1,2})?$/.test(t)?Math.round(Number(t)*100):NaN;
export function paidNow(t:typeof blankTerms,total:number){
    return t.kind==="terms"?0:t.amount==="full"?total:parse(t.amount);
}
export function Terms({value:t,total,onChange,existing=false}:{value:typeof blankTerms;total:number;onChange:(v:typeof blankTerms)=>void;existing?:boolean}){
    const credit=t.kind==="terms",full=t.amount==="full";
    const paid=paidNow(t,total);
    return <section>
        {!existing&&<label>Payment status<select value={credit?"credit":full?"full":"partial"} onChange={e=>onChange({...t,kind:e.target.value==="credit"?"terms":"payment",amount:e.target.value==="full"?"full":""})}>
            <option value="credit">Credit · nothing paid</option><option value="partial">Part paid</option><option value="full">Paid in full</option>
        </select></label>}
        {!credit&&<>
            {!full&&<label>Paid amount (₹)<input value={t.amount} required inputMode="decimal" onChange={e=>onChange({...t,amount:e.target.value})}/></label>}
            <label>Payment method<select value={t.method} onChange={e=>onChange({...t,method:e.target.value})}>{methods.map(m=><option key={m}>{m}</option>)}</select></label>
            {t.method==="Cash drawer"&&<p role="alert">This deducts cash from the current open shift. Do not enter a separate drawer expense.</p>}
        </>}
        {!existing&&!full&&<label>Due date (optional, IST)<input type="date" min="2000-01-01" max="2099-12-31" value={t.due} onChange={e=>onChange({...t,due:e.target.value})}/></label>}
        <label>Note or reference<input maxLength={160} value={t.note} onChange={e=>onChange({...t,note:e.target.value})}/></label>
        {credit||paid>0&&paid<=total?<strong>Remaining · {money(total-paid)}</strong>:<p role="alert">Enter an amount up to {money(total)}.</p>}
    </section>;
}
function csv(rows:Invoice[],outlet:string){
    const values:(string|number)[][]=[["Outlet","Supplier","Invoice","Purchased IST","Invoice INR","Net paid INR","Outstanding INR","Due","Status","Entry","Event IST","Signed INR","Method","Reverses entry","Event due","Note","Staff"]];
    for(const p of rows){
        values.push([outlet,p.supplier,p.invoice,local(p.createdAt),(p.total/100).toFixed(2),p.paid===null?"":(p.paid/100).toFixed(2),p.outstanding===null?"":(p.outstanding/100).toFixed(2),p.due,p.state]);
        p.settlement?.entries.forEach((e,i)=>values.push([outlet,p.supplier,p.invoice,"","","","","","",(i+1)+" "+e.kind,local(e.at),e.amount/100,e.method,e.reverses||"",e.due,e.note,e.by]));
    }
    const text=values.map(row=>row.map(v=>'"'+(typeof v==="number"?String(v):v.replace(/^\s*[=+@-]/,"'$&")).replaceAll('"','""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\ufeff",text],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="supplier-statement.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
type Save=(body?:unknown)=>Promise<boolean>;
function Detail({p,owner,save}:{p:Invoice;owner:boolean;save:Save}){
    const [payment,edit]=useState({...blankTerms,kind:"payment",amount:"full",due:p.due});
    const [due,setDue]=useState(p.due),[reason,setReason]=useState("");
    const events=p.settlement?.entries??[];
    const remaining=p.outstanding??p.total;
    const amount=paidNow(payment,remaining);
    function post(body:object,question:string){
        if(window.confirm(p.supplier+" · "+p.invoice+"\n"+question))void save({...body,id:p._id,version:p.version});
    }
    return <details>
        <summary><b>{p.invoice} · {p.supplier}</b> · {p.state} · Outstanding {money(p.outstanding)} {p.due&&remaining>0?" · Due "+p.due:""}</summary>
        <p>{local(p.createdAt)} IST · Invoice {money(p.total)} · Paid {money(p.paid)}</p>
        {!events.length&&<p>Older invoice. Check previous records before confirming credit or recording an earlier payment. Use cash outside drawer for historical cash already accounted for.</p>}
        {owner&&remaining>0&&<>
            <label>Due date (IST)<input type="date" min="2000-01-01" max="2099-12-31" value={due} onChange={e=>setDue(e.target.value)}/></label>
            <button disabled={!!p.version&&due===p.due} onClick={()=>post({kind:"terms",due},(p.version?"Set due date":"Confirm full amount outstanding")+" · "+(due||"No date")+"?")}>{p.version?"Save due date":"Confirm unpaid"}</button>
            <h3>Record payment</h3>
            <button aria-pressed={payment.amount==="full"} onClick={()=>edit({...payment,amount:"full"})}>Full balance</button>{" "}
            <button aria-pressed={payment.amount!=="full"} onClick={()=>edit({...payment,amount:""})}>Partial payment</button>
            <Terms existing value={payment} onChange={edit} total={remaining}/>
            <button className={s.primary} disabled={!(amount>0&&amount<=remaining)} onClick={()=>post({...payment,due}, "Record "+money(amount)+" via "+payment.method+"? Remaining "+money(remaining-amount)+(payment.method==="Cash drawer"?" · Deduct from open drawer":""))}>Record payment</button>
        </>}
        <h3>Payment history</h3>
        {owner&&events.some(e=>e.kind==="payment")&&<label>Reason for correcting a payment<input placeholder="Required to reverse an entry" maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
        {events.map((e,i)=>{
            const reversed=events.some(x=>x.reverses===i+1);
            return <section key={i}>
                <b>#{i+1} · {e.kind==="terms"?"Terms":e.kind==="reversal"?"Reversal of #"+e.reverses:"Payment"} {e.amount?money(e.amount)+" · "+e.method:""} {reversed?" · Reversed":""}</b>
                <p>{local(e.at)} IST · {e.by} · Due {e.due||"unset"} · {e.note}</p>
                {owner&&e.kind==="payment"&&!reversed&&<button disabled={reason.trim().length<3} onClick={()=>post({kind:"reversal",note:reason,reverses:i+1},"Reverse entry #"+(i+1)+" for "+money(e.amount)+"? "+(e.method==="Cash drawer"?"Only continue if the money is back in the current drawer.":"No money will be transferred."))}>Reverse payment</button>}
            </section>;
        })}
    </details>;
}
export default function SupplierPayments({report,vendors,owner,save,outlet}:{report:Statement;vendors:Vendor[];owner:boolean;save:Save;outlet:string}){
    const [supplier,pick]=useState(""),[filter,status]=useState("All"),[search,find]=useState("");
    const all=report.invoices.filter(p=>!supplier||p.supplierId===supplier);
    const rows=all.filter(p=>(filter==="All"||filter===p.state||filter==="Outstanding"&&!!p.outstanding)&&p.invoice.toLowerCase().includes(search.trim().toLowerCase()));
    const sum=(items:Invoice[],k:"total"|"paid"|"outstanding")=>items.reduce((n,p)=>n+(p[k]??0),0);
    const late=all.filter(p=>p.state==="Overdue"),unknown=all.filter(p=>p.state==="Needs review");
    return <>
        <p>As of {report.today} IST · Records only. No money is transferred. Stock and operating expenses stay unchanged when you settle an invoice.</p>
        <label>Supplier<select value={supplier} onChange={e=>pick(e.target.value)}><option value="">All suppliers</option>
            {vendors.map(v=><option value={v._id} key={v._id}>{v.name} {v.phone}</option>)}</select></label>
        <section><b>Known outstanding · {money(sum(all,"outstanding"))}</b>
            <p>{all.length} invoices · Purchased {money(sum(all,"total"))} · Known paid {money(sum(all,"paid"))}</p>
            {!!late.length&&<p role="alert">{late.length} overdue · {money(sum(late,"outstanding"))}</p>}
            {!!unknown.length&&<p role="alert">{unknown.length} need review · {money(sum(unknown,"total"))} excluded from paid and outstanding.</p>}
        </section>
        {!supplier&&<details><summary>Balances by supplier</summary>{vendors.map(v=>{
            const items=all.filter(p=>p.supplierId===v._id);
            return <div className={s.head} key={v._id}><button onClick={()=>pick(v._id)}>{v.name}</button>Paid {money(sum(items,"paid"))} · Due {money(sum(items,"outstanding"))} · Review {items.filter(p=>p.outstanding===null).length}</div>;
        })}</details>}
        <div className={s.actions}><input placeholder="Search invoice" aria-label="Search invoice" value={search} onChange={e=>find(e.target.value)}/>
            <button onClick={()=>save()}>Refresh</button><button disabled={!rows.length} onClick={()=>csv(rows,outlet)}>Statement CSV ({rows.length})</button></div>
        <div className={s.actions}>{["All","Outstanding","Overdue","Partial","Paid","Needs review"].map(k=><button key={k} aria-pressed={filter===k} onClick={()=>status(k)}>{k}</button>)}</div>
        {!rows.length&&<p>No matching invoices.</p>}
        {rows.map(p=><Detail key={p._id+":"+p.version} p={p} owner={owner} save={save}/>)}
    </>;
}
