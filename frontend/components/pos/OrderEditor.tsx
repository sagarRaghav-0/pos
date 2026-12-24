"use client";
import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { changePortion, money, type Menu, type Choices } from "./menu";
import type { Order } from "./Payments";
import s from "./OrderHistory.module.css";

type Preview={confirmation:string;summary:Pick<Order["snapshot"],"lines"|"subtotal"|"discount"|"tax"|"deliveryPaise"|"payable">};

export default function OrderEditor({row,menu,back,saved}:{
    row:Order;menu:Menu;back:()=>void;saved:()=>void
}){
    const {getToken}=useAuth();
    const adding=row.status==="PREPARING"||row.status==="READY";
    const [lines,setLines]=useState(()=>adding?[]:row.snapshot.lines.map(l=>{
        const choices:Choices={};
        for(const x of l.extras)(choices[x.groupId]??={})[x.optionId]=x.portions;
        return {productId:l.productId,variantId:l.variant.variantId,quantity:l.quantity,choices};
    }));
    const [reason,setReason]=useState("");
    const [preview,review]=useState<Preview|null>(null);
    const [busy,lock]=useState(false);
    const [error,warn]=useState("");
    function change(i:number,delta:Partial<typeof lines[number]>){
        setLines(current=>current.map((l,j)=>j===i?{...l,...delta}:l));
        warn("");
    }
    async function submit(){
        if(busy)return;
        lock(true);warn("");
        const ctrl=new AbortController();
        const timer=setTimeout(()=>ctrl.abort(),20000);
        try{
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            const token=await getToken();
            if(!token||!base)throw Error("Check sign-in and API settings.");
            const r=await fetch(base+"/api/outlets/"+menu.outletId+(adding?"/pos/add-items":"/pos/edit-order"),{
                method:"POST",cache:"no-store",signal:ctrl.signal,
                headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                body:JSON.stringify({id:row._id,editNo:row.editNo??0,lines,reason:reason.trim(),confirmation:preview?.confirmation})
            });
            const data=await r.json();
            if(!r.ok){warn(data.message||"Refresh order history.");review(null);return;}
            if(data.outletId!==menu.outletId)throw Error();
            if(preview){
                if(data.updated!==row._id||data.payable!==preview.summary.payable)throw Error();
                saved();
            }else{
                if(!data.confirmation||!Array.isArray(data.summary?.lines))throw Error();
                review(data);
            }
        }catch{warn("Response unconfirmed. Refresh history before trying again.");review(null);}
        finally{clearTimeout(timer);lock(false);}
    }
    return <section className="grid gap-3">
        <strong>{adding?(preview?"Review addition":"Add items"):preview?"Review changes":"Edit order"} #{row._id.slice(0,8).toUpperCase()} · {money(row.snapshot.payable)}</strong>
        {adding?<small>Only new items go to the kitchen. Stock changes when their preparation starts.</small>:<small>Current menu prices apply to all items. Stock changes when preparation starts.</small>}
        {preview?<div className="grid gap-2 rounded-xl bg-white p-4">
            {preview.summary.lines.map((l,i)=><div key={i}>
                <strong>{l.quantity} × {l.name} · {l.variant.name} · {money(l.linePaise)}</strong>
                {l.extras.map(x=><p key={x.groupId+x.optionId}>{x.name} × {x.portions} per item</p>)}
            </div>)}
            {adding&&<strong>Combined bill · Subtotal {money(preview.summary.subtotal)}</strong>}
            <p>Discount {money(preview.summary.discount)} · Tax {money(preview.summary.tax)} · Delivery {money(preview.summary.deliveryPaise)}</p>
            <strong>Total {money(row.snapshot.payable)} → {money(preview.summary.payable)}</strong>
            {!adding&&<p>{reason}</p>}
        </div>:<fieldset disabled={busy} className="grid gap-3">
            {adding&&<label>Add a product
                <select value="" disabled={lines.length>=50} onChange={e=>{
                    const p=menu.products.find(x=>x.productId===e.target.value);
                    if(p)setLines(current=>[...current,{productId:p.productId,variantId:p.variants[0].variantId,choices:{},quantity:1}]);
                    warn("");
                }}>
                    <option value="">Choose a product…</option>
                    {menu.products.map(p=><option key={p.productId} value={p.productId}>{p.name}</option>)}
                </select>
            </label>}
            {lines.map((l,i)=>{
                const p=menu.products.find(x=>x.productId===l.productId);
                if(!p)return <p role="alert" key={i}>Item unavailable. Reload the menu.</p>;
                return <div key={i} className="rounded-xl bg-white p-4">
                    <header><strong>{p.name}</strong>
                        {adding&&<button onClick={()=>setLines(current=>current.filter((_,j)=>i!==j))}>Remove item</button>}
                    </header>
                    <div className={s.detail}>
                        <label>Size<select value={l.variantId} onChange={e=>change(i,{variantId:e.target.value})}>
                            {!p.variants.some(v=>v.variantId===l.variantId)&&<option value={l.variantId}>Choose size</option>}
                            {p.variants.map(v=><option key={v.variantId} value={v.variantId}>{v.name} · {money(v.pricePaise)}</option>)}
                        </select></label>
                        <label>Quantity<input type="number" min="1" step="1" value={l.quantity||""}
                            onChange={e=>change(i,{quantity:Number(e.target.value)})}/></label>
                    </div>
                    {p.addonGroups.map(g=><div key={g.addonGroupId}>
                        <small>{g.name} · Choose {g.minSelections}–{g.maxSelections} per item</small>
                        {g.options.map(o=>{
                            const n=l.choices[g.addonGroupId]?.[o.optionId]??0;
                            const step=(d:number)=>changePortion(l.choices,g,o.optionId,d);
                            return <div key={o.optionId} className="my-2 flex flex-wrap items-center gap-2">
                                <span className="mr-auto">{o.name} · {money(o.pricePaise)}</span>
                                <button aria-label={"Remove "+o.name} disabled={!n} onClick={()=>change(i,{choices:step(-1)})}>−</button>
                                {n}<button aria-label={"Add "+o.name} disabled={step(1)===l.choices} onClick={()=>change(i,{choices:step(1)})}>+</button>
                            </div>;
                        })}
                    </div>)}
                </div>;
            })}
            {!adding&&<label>Reason for change<input maxLength={200} value={reason} placeholder="Customer requested a larger pizza" onChange={e=>setReason(e.target.value)}/></label>}
        </fieldset>}
        {error&&<p role="alert">{error}</p>}
        <footer><button disabled={busy} onClick={()=>preview?review(null):back()}>{preview?"Go back":"Discard changes"}</button>
        <button className={s.primary} disabled={busy||!lines.length||(!adding&&reason.trim().length<3)||lines.some(l=>!Number.isSafeInteger(l.quantity)||l.quantity<1)}
            onClick={submit}>{busy?"Please wait…":adding?(preview?"Confirm addition":"Review addition"):preview?"Confirm changes":"Review changes"}</button></footer>
    </section>;
}
