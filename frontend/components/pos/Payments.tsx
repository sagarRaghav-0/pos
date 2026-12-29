"use client";
import {printBill} from "./printClient";
import { useAuth } from "@clerk/nextjs";
import { useRef, useState } from "react";
import s from "./Payments.module.css";

export type Order = {
    cancellation?:{refundDue?:number;refunds?:{at:string;amount:number;method?:string}[]};
    editNo?:number; _id:string; createdAt:string; status:string; paymentStatus:"UNPAID"|"PAID";
    payment?:{tableGroup?:string;parts?:{method:string;amount:number}[];method:string;received:number;change:number;at:string;amount:number};
    snapshot:{
        mode:string; table:string; subtotal:number; discount:number; tax:number;
        rules:{taxMode:string;taxBps:number}; deliveryPaise:number; payable:number;
        lines:{productId:string;quantity:number;name:string;variant:{variantId:string;name:string};unitPaise:number;linePaise:number;
            extras:{groupId:string;optionId:string;name:string;portions:number;pricePaise:number}[]}[];
    };
};
const rs=(n:number)=>"₹"+(n/100).toFixed(2);
const refNo=(o:Order)=>"#"+o._id.slice(0,8).toUpperCase();
const when=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
const label=(o:Order)=>o.snapshot.mode+(o.snapshot.table?" · Table "+o.snapshot.table:"");
export function bill(o:Order,outlet:string){
    const b=o.snapshot,p=o.payment;
    const refunds=o.cancellation?.refunds??[];
    return [
        outlet, (p?"Payment receipt ":"Order ")+refNo(o),when(o.createdAt),label(o),
        ...(p?.tableGroup?["Table payment #"+p.tableGroup.slice(0,8).toUpperCase()]:[]),
        "-------------------------------",
        ...b.lines.flatMap(l=>[
            l.quantity+" × "+l.name+" · "+l.variant.name,
            ...l.extras.map(e=>" + "+e.name+" × "+e.portions+" per item"),
            rs(l.unitPaise)+" each    "+rs(l.linePaise)
        ]),
        "-------------------------------",
        "Subtotal   "+rs(b.subtotal),"Discount  −"+rs(b.discount),
        "Tax ("+b.rules.taxBps/100+"% "+b.rules.taxMode+") "+rs(b.tax),
        "Delivery   "+rs(b.deliveryPaise),"Total      "+rs(b.payable),
        ...(p?["Paid by "+p.method+"  "+rs(p.amount),when(p.at),
            ...(p.parts??[]).map(x=>"  "+x.method+"  "+rs(x.amount)),
            ...(p.method==="Cash"?["Received   "+rs(p.received),"Change     "+rs(p.change)]:[]),
            ...(o.status==="CANCELLED"?["CANCELLED",...refunds.map(e=>"Refund recorded "+rs(e.amount)+(p.method==="Split"?" "+e.method:"")+" · "+when(e.at)),o.cancellation?.refundDue===undefined?"Check refund status":
                o.cancellation.refundDue?"Refund due "+rs(o.cancellation.refundDue):refunds.length?"Fully refunded":"No refund due"]:["Thank you!"])]:["UNPAID"])
    ].join("\n");
}
const channels=["Cash","UPI","Card"] as const;
const blank={Cash:"",UPI:"",Card:""};
export function splitSummary(values:typeof blank,due:number){
    const parts=channels.filter(m=>values[m]!=="").map(method=>{
        const value=values[method];
        const [whole,decimal=""]=value.split(".");
        const amount=/^\d{1,12}(?:\.\d{1,2})?$/.test(value)?Number(whole)*100+Number(decimal.padEnd(2,"0")):NaN;
        return {method,amount};
    });
    const left=due-parts.reduce((sum,x)=>sum+x.amount,0);
    const invalid=parts.some(x=>!Number.isSafeInteger(x.amount)||x.amount<=0);
    return {parts,left,invalid,valid:!invalid&&parts.length>=2&&left===0};
}
class ShiftClosed extends Error {}
export default function Payments({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null);
    const [rows,setRows]=useState<Order[]>([]);
    const [order,select]=useState<Order|null>(null);
    const [paid,setPaid]=useState(false);
    const [page,setPage]=useState(0);
    const [original,setOriginal]=useState("");
    const [more,setMore]=useState(false);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState("");
    const [method,setMethod]=useState("Cash");
    const [cashOpen,setCashOpen]=useState(false);
    const [cash,setCash]=useState("");
    const [confirming,confirm]=useState(false);
    const due=order?.snapshot.payable??0;
    const received=method==="Cash"?(/^\d+(?:\.\d{1,2})?$/.test(cash)?Math.round(Number(cash)*100):NaN):due;
    const [values,setValues]=useState(blank);
    const split=splitSummary(values,due);
    const blocked=!cashOpen&&due>0&&(method==="Cash"||(method==="Split"&&values.Cash!==""));
    const valid=method==="Split"?split.valid:Number.isSafeInteger(received)&&received>=due&&(due>0||received===0);
    async function request(path:string,body?:object){
        const token=await getToken();
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!base||!token) throw Error();
        const r=await fetch(base+"/api/outlets/"+outletId+"/pos/payments"+path,{
            method:body?"POST":"GET",cache:"no-store",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
            body:body?JSON.stringify(body):undefined
        });
        const data=await r.json();
        if(r.status===409&&data?.code==="SHIFT_CLOSED")throw new ShiftClosed(data.message);
        if(!r.ok||data.outletId!==outletId)throw Error();
        return data;
    }
    async function list(history:boolean,n=0){
        setBusy(true);setError("");select(null);setRows([]);setMore(false);setPage(n);setPaid(history);
        try{
            const result=await request("?state="+(history?"PAID":"UNPAID")+"&page="+n);
            if(!Array.isArray(result.rows))throw Error();
            setCashOpen(result.cashOpen===true);setRows(result.rows);setMore(result.more);
        }catch{setError("Could not load orders. Refresh to try again.");}
        finally{setBusy(false);}
    }
    async function save(){
        if(!order||busy||blocked||!valid||!confirming)return;
        setBusy(true);
        try{
            const {row}=await request("/"+order._id,{editNo:order.editNo??0,expected:due,method,...(method==="Split"?{parts:split.parts}:{received})});
            if(row?._id!==order._id||row.paymentStatus!=="PAID"||!row.payment)throw Error();
            select(row);setPaid(true);setPage(0);setOriginal(row._id);
            void printBill(outletId,outletName,getToken,row._id,"auto",setError).then(opened=>{if(opened)setOriginal("")});
        }catch(e){
            if(e instanceof ShiftClosed){
                setCashOpen(false);setValues(blank);
                setError(e.message+" Payment was not saved. Check the cash already received before retrying.");
            }else{
                select(null);setRows([]);setMore(false);setError("Payment unconfirmed. Check Receipts before collecting or retrying.");
            }
        }
        finally{setBusy(false);confirm(false);}
    }
    return <>
        <button className={s.launch} type="button" onClick={()=>{dialog.current?.showModal();void list(false);}}>Payments &amp; receipts</button>
        <dialog ref={dialog} className={s.box} aria-label="Payments and receipts" onCancel={e=>{if(busy)e.preventDefault();}}>
            <header><strong>{outletName}</strong><button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></header>
            <nav>
                <button disabled={busy} aria-pressed={!paid} onClick={()=>list(false)}>Unpaid</button>
                <button disabled={busy} aria-pressed={paid} onClick={()=>list(true)}>Receipts</button>
                <button disabled={busy} onClick={()=>list(paid,page)}>Refresh</button>
            </nav>
            {error&&<p role="alert">{error}</p>}
            {busy?<p role="status">Please wait…</p>:order?<>
                <pre>{bill(order,outletName)}</pre>
                {order.paymentStatus==="UNPAID"&&<button onClick={()=>printBill(outletId,outletName,getToken,order._id,"bill",setError)}>Preview unpaid bill</button>}
                {order.paymentStatus==="PAID"?<button className={s.primary} onClick={()=>printBill(outletId,outletName,getToken,order._id,original===order._id?"bill":"copy",setError).then(opened=>{if(opened)setOriginal("")})}>{original===order._id?"Preview receipt":"Reprint receipt"}</button>:<>
                    {!cashOpen&&due>0&&<p role="status">Cash is unavailable. Open a shift in Cash register, then refresh payments. UPI and card are available.</p>}
                    <nav>{[...channels,"Split"].map(m=><button key={m} aria-pressed={method===m}
                        disabled={confirming||(m==="Cash"&&due>0&&!cashOpen)||(!due&&m!=="Cash")} onClick={()=>setMethod(m)}>{m}</button>)}</nav>
                    {method==="Split"?<section>
                        <strong>Split {rs(due)}</strong>
                        <small>Enter exact amounts for two or three methods. Leave unused fields blank. Give any cash change separately.</small>
                        {channels.map(m=><label key={m}>{m} (₹)
                            <input disabled={confirming||(m==="Cash"&&!cashOpen)} inputMode="decimal" placeholder="0.00" value={values[m]}
                                onChange={e=>setValues({...values,[m]:e.target.value})}/>
                        </label>)}
                        <p aria-live="polite">{split.invalid?"Use positive amounts with up to two decimal places.":
                            split.left<0?"Over by "+rs(-split.left):split.left>0?"Remaining "+rs(split.left):
                            split.valid?"Balanced · "+rs(due):"Choose at least two methods."}</p>
                        <small>Verify each payment before confirming. This records all amounts together and does not process transactions.</small>
                    </section>:method==="Cash"?<label>Cash received (₹)
                        <input disabled={confirming||blocked} value={cash} inputMode="decimal" onChange={e=>setCash(e.target.value)}/>
                        {valid?"Change due "+rs(received-due):"Enter at least "+rs(due)+" with up to two decimal places."}
                    </label>:<p>Verify the {method} payment on your merchant device first. This only records the payment.</p>}
                    {confirming?<><p>Confirm you received {rs(received)} by {method} for {refNo(order)}.</p>
                        <button className={s.primary} onClick={save}>Confirm payment · {rs(due)}</button>
                        <button onClick={()=>confirm(false)}>Go back</button></>:
                        <button className={s.primary} disabled={blocked||!valid} onClick={()=>confirm(true)}>Review payment</button>}
                </>}
            </>:<>
                {!rows.length&&!error&&<p>{paid?"No receipts here.":"No unpaid orders here."}</p>}
                {rows.map(o=><button key={o._id} className={s.item} onClick={()=>{
                    setOriginal("");select(o);setValues(blank);setMethod("Cash");setCash((o.snapshot.payable/100).toFixed(2));confirm(false);setError("");
                }}><strong>{refNo(o)} · {label(o)} · {rs(o.snapshot.payable)}</strong>
                    <small>{when(o.createdAt)} · {o.status} · {o.payment?.method??o.paymentStatus}</small></button>)}
                {page>0&&<button onClick={()=>list(paid,page-1)}>Previous</button>}
                {more&&<button onClick={()=>list(paid,page+1)}>Next</button>}
            </>}
        </dialog>
    </>;
}
