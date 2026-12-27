"use client";

import { useAuth } from "@clerk/nextjs";
import { useRef, useState } from "react";
import { money, type Line } from "./menu";
import s from "./PosContent.module.css";

type Draft = {
    mode: string; table: string; name: string; phone: string; address: string;
    fee: number; discount: number; discountMode: string; version: number;
    lines: Pick<Line,"productId"|"variantId"|"quantity"|"choices">[];
};
type Props = {
    member?:import("./Customers").Member|null;
    claim?:{id:string;token:string};
    outletId: string; draft: Draft; cart: Line[]; expected: number;
    lock: (value:boolean)=>void; saved: (message:string)=>void;
};
type Review = { payload:string; confirmation:string; orderId:string };
export function OrderAction({member,claim,outletId,draft,cart,expected,lock,saved}: Props) {
    const {getToken}=useAuth();
    const customer=member?{id:member.id,reward:member.reward,version:member.version}:undefined;
    const payload=JSON.stringify({draft,customer,claim});
    const [review,setReview]=useState<Review|null>(null);
    const [busy,setBusy]=useState(false);
    const [uncertain,setUncertain]=useState(false);
    const [warning,setWarning]=useState("");
    const active=useRef(false);
    const checked=review?.payload===payload ? review : null;
    async function submit(){
        if(active.current)return;
        active.current=true;
        setBusy(true);setWarning("");lock(true);
        let keepLocked=uncertain;
        const ctrl=new AbortController();
        const timer=setTimeout(()=>ctrl.abort(),25000);
        try {
            const token=await getToken();
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!base || !token)throw Error("Check your sign-in and API settings.");
            const body=checked ? {draft,claim,customer,confirmation:checked.confirmation,orderId:checked.orderId} : {draft,claim,customer};
            if(checked)keepLocked=true;
            const response=await fetch(base+"/api/outlets/"+outletId+"/pos/"+(checked?"orders":"quote"),{
                method:"POST",signal:ctrl.signal,cache:"no-store",
                headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                body:JSON.stringify(body),
            });
            const result=await response.json().catch(()=>null);
            if(!response.ok || result?.success!==true){
                if(result?.success===false && [400,409].includes(response.status)){
                    keepLocked=false;setReview(null);
                }
                throw Error(result?.message || "Could not confirm the response. Check your connection.");
            }
            const data=result.data;
            if(data?.outletId!==outletId)throw Error("Unexpected outlet response.");
            if(checked){
                if(data.orderId!==checked.orderId || data.payable!==expected)throw Error("Check the order reference before retrying.");
                keepLocked=false;
                saved("Order "+checked.orderId.slice(0,8).toUpperCase()+" placed · "+money(expected)+" · Unpaid");
            }else{
                const bill=data.snapshot;
                if(!bill || bill.payable!==expected || !Array.isArray(bill.lines) || bill.lines.length!==cart.length ||
                    !cart.every((line,i)=>line.unit===bill.lines[i]?.unitPaise && line.quantity===bill.lines[i]?.quantity)){
                    throw Error("Menu prices changed. Check the new menu before ordering.");
                }
                if(typeof data.confirmation!=="string" || !crypto.randomUUID)throw Error("Use HTTPS or localhost and check the backend version.");
                setReview({payload,confirmation:data.confirmation,orderId:crypto.randomUUID()});
            }
        }catch(error){
            setWarning(error instanceof Error ? error.message : "Unable to confirm the order.");
        }finally{
            clearTimeout(timer);active.current=false;setBusy(false);setUncertain(keepLocked);lock(keepLocked);
        }
    }
    return <div className="mt-3 grid gap-2">
        {warning && <div role="alert" className="text-sm text-tomato">{warning}</div>}
        {uncertain && checked && <p>Save unconfirmed. Keep this page open and retry with reference {checked.orderId}.</p>}
        {checked && !uncertain && <p role="status">Server verified · {member?member.name+" · ":""}{draft.mode} · {money(expected)}</p>}
        <button type="button" disabled={busy} className={s.primary} onClick={submit}>
            {busy ? "Please wait…" : uncertain ? "Retry same order" : checked ? "Place order · "+money(expected) : "Review order"}
        </button>
        {checked && !busy && !uncertain && <button type="button" className={s.clearDetails}
            onClick={()=>setReview(null)}>Cancel review</button>}
    </div>;
}
