"use client";
import { useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import RefundForm from "./RefundForm";
import OrderEditor from "./OrderEditor";
import { money, type Menu } from "./menu";
import { bill, type Order } from "./Payments";
import s from "./OrderHistory.module.css";

type Row=Omit<Order,"cancellation"> & {tableMoves?:{at:string;kind:string;from:string;to:string}[];__v?:number;rounds?:{id:string;at:string;status:string;start:number;end:number;from:number;to:number}[];edits?:{at:string;reason:string;from:number;to:number}[];kitchenHistory?:{ticketId?:string;status:string;at:string}[];cancellation?:{at:string;reason:string;previousStatus?:string;refundDue?:number;refundStatus?:string;refunds?:{at:string;amount:number;reason:string;id:string;by:string;method:string}[]}};
const amount=(n:number)=>"₹"+(n/100).toFixed(2);
const number=(r:Row)=>"#"+r._id.slice(0,8).toUpperCase();
const date=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
const stage=(v:string)=>v.replaceAll("_"," ");
const initial={ref:"",table:"",from:"",to:"",status:"",payment:""};
const states=["PLACED","PREPARING","READY","HANDED_OFF","CANCELLED"];
const methods=["UNPAID","PAID","Cash","UPI","Card","Split"];
export default function OrderHistory({menu,outletId,outletName}:{menu:Menu;outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null);
    const [query,setQuery]=useState(initial);
    const [applied,setApplied]=useState(initial);
    const [page,setPage]=useState(0);
    const [more,setMore]=useState(false);
    const [rows,setRows]=useState<Row[]>([]);
    const [row,select]=useState<Row|null>(null);
    const [allowed,allow]=useState(false);
    const [busy,setBusy]=useState(false);
    const [notice,setNotice]=useState("");
    const [error,setError]=useState("");
    const [reason,setReason]=useState("");
    const [review,setReview]=useState(false);
    const [editing,edit]=useState(false);
    function reset(){
        edit(false);
        select(null);setReview(false);setReason("");setNotice("");setError("");
    }
    async function request(path:string,body?:object){
        const token=await getToken();
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!token||!base)throw Error("Check your session and API settings.");
        const r=await fetch(base+"/api/outlets/"+outletId+"/pos/history"+path,{
            method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
            cache:"no-store",body:body?JSON.stringify(body):undefined
        });
        const data=await r.json();
        if(!r.ok||data?.outletId!==outletId)throw Error(data?.message||"Unable to verify this outlet.");
        return data;
    }
    async function load(q:typeof initial,n=0,message=""){
        reset();setBusy(true);setNotice(message);setApplied(q);setQuery(q);setPage(n);
        setRows([]);setMore(false);allow(false);
        try{
            const data=await request("?"+new URLSearchParams({...q,page:String(n)}));
            if(!Array.isArray(data.rows))throw Error("Unexpected order history.");
            setRows(data.rows);setMore(data.more===true);allow(data.canCancel===true);
        }catch(e){setError(e instanceof Error?e.message:"Could not load history.");}
        finally{setBusy(false);}
    }
    async function cancelOrder(){
        if(!row||busy||!allowed||!review)return;
        setBusy(true);setError("");
        try{
            const data=await request("/"+row._id+"/cancel",{editNo:row.editNo??0,reason:reason.trim()});
            if(data.cancelled!==row._id)throw Error();
            await load(initial,0,"Cancelled "+number(row)+".");
        }catch{
            setError("Cancellation unconfirmed. Return to orders and refresh to check its status.");
            allow(false);setReview(false);setBusy(false);
        }
    }
    async function cancelPaid(){
        if(!row?.payment||!review||busy||!allowed||row.paymentStatus!=="PAID")return;
        setBusy(true);setError("");
        try{
            const data=await request("/"+row._id+"/cancel-paid",{confirm:true,version:row.__v,status:row.status,
                method:row.payment.method,amount:row.payment.amount,reason:reason.trim()});
            if(data.cancelled!==row._id||data.refundDue!==row.payment.amount)throw Error("Check order history.");
            await load(initial,0,"Cancelled "+number(row)+". "+(data.refundDue?
                "Refund due "+amount(data.refundDue)+". No money was returned by the POS.":"No refund due."));
        }catch(e){
            setError((e instanceof Error?e.message:"Cancellation unconfirmed.")+" Check order history before retrying.");
            allow(false);setReview(false);setBusy(false);
        }
    }
    async function recordRefund(n:number,reason:string,method:string){
        const due=row?.cancellation?.refundDue;
        if(!row?.payment||!due||!allowed||busy||row.status!=="CANCELLED")return;
        setBusy(true);setError("");
        try{
            const result=await request("/"+row._id+"/refund",{version:row.__v,method,...(row.payment.method==="Split"?{split:true}:{}),
                amount:n,due,reason,returned:true});
            if(result.orderId!==row._id||result.refundDue!==due-n)throw Error("Unable to verify balance.");
            await load(applied,page,number(row)+" · Recorded "+amount(n)+" · Remaining due "+amount(due-n));
        }catch(e){
            setError((e instanceof Error?e.message:"Recording unconfirmed.")+" Refresh order history before retrying. Do not return money twice.");
            allow(false);setBusy(false);
        }
    }
    function print(r:Row){
        const w=window.open("","_blank","width=460,height=680");
        if(!w){setError("Allow pop-ups to print.");return;}
        w.opener=null;w.document.title="Receipt "+number(r);
        const style=w.document.createElement("style");
        style.textContent="@page{margin:0}body{margin:4mm}pre{width:70mm;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 monospace}";
        w.document.head.append(style);
        const pre=w.document.createElement("pre");
        pre.textContent=bill(r,outletName);
        w.document.body.append(pre);w.focus();w.print();
    }
    return <>
        <button type="button" className={s.launch} onClick={()=>{edit(false);modal.current?.showModal();void load(initial);}}>Order history</button>
        <dialog ref={modal} aria-label="Order history" className={s.box} onCancel={e=>{if(busy)e.preventDefault();}}>
            <header><div><h2 className="font-anton">Order history</h2><small>{outletName} · IST</small></div>
                <button disabled={busy} onClick={()=>modal.current?.close()}>Close</button></header>
            {notice&&<p role="status">{notice}</p>}
            {error&&<p role="alert">{error}</p>}
            {busy?<p role="status">Please wait…</p>:row&&editing?<OrderEditor row={row} menu={menu} back={()=>edit(false)}
                saved={()=>load(applied,page,"Updated "+number(row)+".")}/>:row?<section>
                <button onClick={()=>load(applied,page)}>← Back to orders</button>
                <div className={s.detail}>
                    <pre>{bill(row,outletName).replace(/UNPAID$/,row.status==="CANCELLED"?"CANCELLED · No payment due":"UNPAID")}</pre>
                    <div><strong>{number(row)} · {stage(row.status)}</strong>
                        <p>Placed · {date(row.createdAt)}</p>
                        {row.tableMoves?.map((m,i)=><p key={"move"+i}>{m.kind==="merge"?"Merged":"Moved"} · {date(m.at)} · Table {m.from} → {m.to}</p>)}
                        {row.edits?.map((e,i)=><p key={i}>Edited · {date(e.at)} · {money(e.from)} → {money(e.to)}<br/>{e.reason}</p>)}
                        {!review&&row.status==="PLACED"&&row.paymentStatus==="UNPAID"&&
                            <button className={s.primary} onClick={()=>{setError("");edit(true);}}>Edit order</button>}
                        {row.paymentStatus==="UNPAID"&&(row.status==="PREPARING"||row.status==="READY")&&
                            <button className={s.primary} onClick={()=>{setError("");edit(true);}}>Add items</button>}
                        {row.rounds?.slice(1).map(t=><div className="my-2 rounded-xl bg-white p-3" key={t.id}>
                            <strong>Added · #{t.id.slice(0,8).toUpperCase()} · {row.status==="CANCELLED"?"At cancellation · ":""}{stage(t.status)}</strong>
                            <small>{date(t.at)} · {money(t.from)} → {money(t.to)}</small>
                            {row.snapshot.lines.slice(t.start,t.end).map((l,i)=><p key={i}>{l.quantity} × {l.name} · {l.variant.name}
                                {l.extras.map(x=>" + "+x.name+" × "+x.portions).join("")}</p>)}
                        </div>)}
                        {row.kitchenHistory?.map(h=><p key={h.at+h.status+h.ticketId}>{h.ticketId&&"#"+h.ticketId.slice(0,8).toUpperCase()+" · "}{stage(h.status)} · {date(h.at)}</p>)}
                        {row.cancellation&&<p>Cancelled · {date(row.cancellation.at)}<br/>{row.cancellation.reason}
                            {row.cancellation.previousStatus&&<><br/>Previous stage · {stage(row.cancellation.previousStatus)}</>}</p>}
                        {row.paymentStatus==="PAID"&&row.payment&&<button className={s.primary} onClick={()=>print(row)}>Reprint receipt</button>}
                        {row.status==="CANCELLED"&&row.payment&&row.cancellation&&<>
                            {row.cancellation.refunds?.map(e=><div key={e.id} className="my-2 rounded-xl bg-white p-3">
                                <strong>{amount(e.amount)} returned · {e.method}</strong>
                                <small>{date(e.at)} · #{e.id.slice(0,8)}</small>
                                <div>{e.reason}</div>{allowed&&<small>Recorded by {e.by}</small>}
                            </div>)}
                            {row.cancellation.refundStatus==="REFUNDED"&&<p role="status">Fully refunded</p>}
                            {allowed&&row.paymentStatus==="PAID"&&row.cancellation.refundDue!==undefined&&row.cancellation.refundDue>0&&
                                (row.payment.parts??[{method:row.payment.method,amount:row.payment.amount}]).map(part=>{
                                    const returned=(row.cancellation?.refunds??[]).filter(e=>e.method===part.method)
                                        .reduce((sum,e)=>sum+e.amount,0);
                                    const left=part.amount-returned;
                                    return left>0?<div key={part.method} className="my-2">
                                        {row.payment?.method==="Split"&&<small>{part.method} balance · {amount(left)}</small>}
                                        <RefundForm due={left} method={part.method} record={(n,note)=>recordRefund(n,note,part.method)}/>
                                    </div>:null;
                                })}
                        </>}
                        {allowed&&row.paymentStatus==="PAID"&&row.payment&&row.status!=="CANCELLED"&&!row.cancellation&&
                            (review?<div className="mt-3 rounded-xl border border-red-200 bg-white p-4">
                                <strong>Cancel entire paid order {number(row)}?</strong>
                                <p>Paid by {row.payment.method} · {amount(row.payment.amount)}</p>
                                <p><strong>Refund due · {amount(row.payment.amount)}</strong></p>
                                <p>This permanently cancels all tickets and excludes this sale from reports. The POS keeps the receipt and does not return money.</p>
                                <p>Notify the kitchen about any active tickets. Prepared ingredients stay deducted. Unstarted tickets use no stock.</p>
                                <label>Reason for cancellation<input maxLength={200} placeholder="Enter at least 3 characters"
                                    value={reason} onChange={e=>setReason(e.target.value)}/></label>
                                <button onClick={()=>{setReview(false);setReason("");}}>Keep order</button>{" "}
                                <button className={s.primary} disabled={reason.trim().length<3||!Number.isSafeInteger(row.__v)||
                                    row.payment.amount!==row.snapshot.payable} onClick={cancelPaid}>Confirm paid cancellation</button>
                            </div>:<button onClick={()=>setReview(true)}>Cancel paid order</button>)}
                        {allowed&&row.status==="PLACED"&&row.paymentStatus==="UNPAID"&&
                            (review?<div><p>This removes {number(row)} from Kitchen and Unpaid. This cannot be undone.</p>
                                <label>Reason for cancellation<input maxLength={200} value={reason} onChange={e=>setReason(e.target.value)}/></label>
                                <button onClick={()=>setReview(false)}>Keep order</button>{" "}
                                <button className={s.primary} disabled={reason.trim().length<3} onClick={cancelOrder}>Confirm cancellation</button>
                            </div>:<button onClick={()=>setReview(true)}>Cancel order</button>)}
                    </div>
                </div>
            </section>:<>
                <form onSubmit={e=>{e.preventDefault();void load(query);}}>
                    <div className={s.filters}>
                        {(["ref","table","from","to"] as const).map(k=><label key={k}>
                            {({ref:"Order reference",table:"Table",from:"From",to:"Through"})[k]}
                            <input type={k==="from"||k==="to"?"date":"text"} placeholder={k==="ref"?"#BE3079EE":undefined}
                                value={query[k]} onChange={e=>setQuery({...query,[k]:e.target.value})}/></label>)}
                        {(["status","payment"] as const).map(k=><label key={k}>{k==="status"?"Order status":"Payment"}
                            <select value={query[k]} onChange={e=>setQuery({...query,[k]:e.target.value})}>
                                <option value="">All</option>
                                {(k==="status"?states:methods).map(v=><option key={v} value={v}>{k==="payment"&&["Cash","UPI","Card"].includes(v)?v+" only":stage(v)}</option>)}
                            </select></label>)}
                    </div>
                    <button className={s.primary}>Search</button>{" "}
                    <button type="button" onClick={()=>load(initial)}>Reset</button>{" "}
                    <button type="button" onClick={()=>load(applied,page)}>Refresh</button>
                </form>
                {!rows.length&&!error&&<p>No matching orders.</p>}
                {rows.map(r=><button key={r._id} className={s.item} onClick={()=>{reset();select(r);}}>
                    <span>{number(r)}<small>{date(r.createdAt)}</small></span>
                    <span>{r.snapshot.mode}{r.snapshot.table&&" · "+r.snapshot.table}<small>{stage(r.status)}</small></span>
                    <span>₹{(r.snapshot.payable/100).toFixed(2)}<small>{r.status==="CANCELLED"?(r.payment?(r.cancellation?.refundDue?"Refund due":r.cancellation?.refundStatus==="REFUNDED"?"Fully refunded":"Paid · cancelled"):"No payment due"):r.payment?.method||r.paymentStatus}</small></span>
                </button>)}
                <footer><button disabled={!page} onClick={()=>load(applied,page-1)}>Previous</button>
                    Page {page+1}<button disabled={!more} onClick={()=>load(applied,page+1)}>Next</button></footer>
            </>}
        </dialog>
    </>;
}
