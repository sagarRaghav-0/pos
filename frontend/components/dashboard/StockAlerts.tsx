"use client";
import {useAuth} from "@clerk/nextjs";
import {useEffect,useRef,useState} from "react";
import s from "./StockAlerts.module.css";

type Row={id:string;name:string;unit:string;status:string;minimum:number|null;balance:number|null;suggested:number|null;estimate:number|null};
type Plan={outletId:string;asOf:string;rows:Row[];out:number;low:number;unset:number;subtotal:number;unpriced:number};
const qty=(n:number|null,u:string)=>n===null?"—":(n/1000).toLocaleString("en-IN",{maximumFractionDigits:3})+" "+u;
const money=(n:number|null)=>n===null?"Unavailable":(n/100).toLocaleString("en-IN",{style:"currency",currency:"INR"});
export default function StockAlerts({outletId,outletName,version}:{outletId:string;outletName:string;version:number}){
    const {getToken}=useAuth(),token=useRef(getToken);
    const [data,set]=useState<Plan|null>(null),[error,warn]=useState(false),[message,tell]=useState("");
    useEffect(()=>{token.current=getToken;},[getToken]);
    useEffect(()=>{
        let closed=false,running=false;
        const ctrl=new AbortController();
        async function load(){
            if(closed||running||document.hidden)return;
            running=true;
            try{
                const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,""),key=await token.current();
                if(!base||!key)throw Error();
                const res=await fetch(base+"/api/outlets/"+outletId+"/pos/reorders",{
                    headers:{Authorization:"Bearer "+key},cache:"no-store",
                    signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(15000)])
                });
                if(!res.ok)throw Error();
                const next:Plan=await res.json();
                if(next.outletId!==outletId||!Array.isArray(next.rows))throw Error();
                if(!closed){set(next);warn(false);tell("");}
            }catch{if(!closed){set(null);warn(true);}}
            finally{running=false;}
        }
        void load();
        const timer=setInterval(load,30000);
        document.addEventListener("visibilitychange",load);
        return ()=>{closed=true;ctrl.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load);};
    },[outletId,version]);
    if(error)return <p role="alert">Stock alerts unavailable. Use Dashboard Refresh to retry.</p>;
    if(!data||data.outletId!==outletId)return <p>Checking stock…</p>;
    const {rows,out,low,unset,subtotal,unpriced}=data;
    const alerts=rows.filter(r=>r.status==="Low"||r.status==="Out of stock");
    const time=new Date(data.asOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
    async function copy(){
        const lines=alerts.map(r=>r.name+" · "+(r.suggested===null?"Set minimum":qty(r.suggested,r.unit))+" · "+money(r.estimate));
        try{await navigator.clipboard.writeText(["Reorder suggestions · "+outletName,time+" IST",...lines].join("\n"));tell("Copied to clipboard.");}
        catch{tell("Clipboard unavailable. Select the list and copy manually.");}
    }
    return <div className={s.panel} data-tone={out?"red":low?"gold":unset||!rows.length?"neutral":"green"}>
        <details>
            <summary><div className={s.top}>
                <b>Stock alerts · {out+low}</b>
                <div className={s.counts}>
                    <span data-tone={out?"red":""}>Out of stock {out}</span>
                    <span data-tone={low?"gold":""}>Low {low}</span>
                    <span>Not set {unset}</span>
                    <span>In stock {rows.length-out-low-unset}</span>
                </div><strong>Reorder list</strong>
            </div></summary>
            <p><b>{outletName}</b> · {time} IST · Current inventory</p>
            {alerts.length>0?<><small>Suggested quantities bring stock to twice the minimum. Estimates use the current average cost. No purchase is created.</small>
                {alerts.map(r=><div key={r.id} className={s.line}>
                    <div><b>{r.name}</b><small>{r.status}</small></div>
                    <div><b>{qty(r.balance,r.unit)}</b><small>Minimum {qty(r.minimum,r.unit)}</small></div>
                    <div><b>{r.suggested===null?"Set minimum":qty(r.suggested,r.unit)}</b><small>Suggested order</small></div>
                    <div><b>{money(r.estimate)}</b><small>Estimated cost</small></div>
                </div>)}
                <div className={s.foot}><b>{unpriced===alerts.length?"Cost unavailable":(unpriced?"Priced items only · ":"Estimated total · ")+money(subtotal)}
                    {unpriced>0&&<small>Without estimate · {unpriced}</small>}</b>
                    <button type="button" onClick={copy}>Copy reorder list</button></div>
                {message&&<p role="status">{message}</p>}
            </>:<p>{!rows.length?"No active ingredients.":unset===rows.length?"No opening balances recorded.":"No low or out-of-stock items among recorded balances."}</p>}
            {unset>0&&<p>Set opening stock in Outlet stock for {rows.filter(r=>r.status==="Not set").map(r=>r.name).join(", ")}.</p>}
        </details>
    </div>;
}
