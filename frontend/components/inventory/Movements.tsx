"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Recipes.module.css";

type Entry={orderId:string;at:string;lines:{ingredientId:string;name:string;unit:string;amount:number;
    before:number;after:number;costPaise?:number|null}[]};
type State={owner:boolean;enabled:boolean;version:number;page:number;more:boolean;rows:Entry[]};
const qty=(n:number)=>(n/1000).toLocaleString("en-IN",{maximumFractionDigits:3});
export default function Movements({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth(),dialog=useRef<HTMLDialogElement>(null);
    const [data,set]=useState<State|null>(null),[busy,lock]=useState(false);
    const [error,warn]=useState(""),[review,ask]=useState(false);
    async function load(page=0,save=false){
        if(busy)return;
        lock(true);warn("");ask(false);
        try{
            const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Check your session and API settings.");
            const url=base+"/api/outlets/"+outletId+"/pos/movements";
            async function api(body?:string){
                const r=await fetch(url+(body?"":"?page="+page),{method:body?"POST":"GET",cache:"no-store",
                    signal:AbortSignal.timeout(25000),headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body});
                const result=await r.json();
                if(!r.ok||result.outletId!==outletId)throw Error(result.message||"Cannot verify this outlet.");
                return result;
            }
            if(save&&data)await api(JSON.stringify({enabled:!data.enabled,version:data.version}));
            set(await api());
        }catch(e){set(null);warn((e instanceof Error?e.message:"Connection failed.")+" Refresh to check current settings.");}
        finally{lock(false);dialog.current?.scrollTo(0,0);}
    }
    return <>
        <button type="button" onClick={()=>{set(null);dialog.current?.showModal();void load();}}>Kitchen deductions</button>
        <dialog ref={dialog} className={s.box} aria-label="Kitchen deductions" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Kitchen deductions</h2><small>{outletName} · IST</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            {error&&<p role="alert">{error}</p>}
            {busy?<p>Loading…</p>:!data?<button onClick={()=>load()}>Refresh</button>:<>
                <section>
                    <h3>Automatic stock deduction · {data.enabled?"On":"Off"}</h3>
                    <p>When enabled, Start preparing uses the current recipes and toppings for every ticket, including waiting orders. Missing mappings or insufficient stock block preparation. Unknown costs allow quantity deductions.</p>
                    {data.owner&&(review?<><p>{data.enabled?"Future starts will skip stock deductions.":"Check all active recipes and opening quantities first."} Change this setting for <b>{outletName}</b>? Existing movements stay unchanged.</p>
                        <div className={s.actions}><button onClick={()=>ask(false)}>Cancel</button>
                        <button className={s.primary} onClick={()=>load(0,true)}>{data.enabled?"Confirm disable":"Confirm enable"}</button></div></>:
                        <button className={s.primary} onClick={()=>ask(true)}>{data.enabled?"Disable deductions":"Enable deductions"}</button>)}
                </section>
                <div className={s.head}><h3>Kitchen movements</h3><button onClick={()=>load()}>Refresh</button></div>
                {!data.rows.length&&<p>No kitchen deductions recorded here.</p>}
                {data.rows.map(r=><article key={r.orderId}><details>
                    <summary>#{r.orderId.slice(0,8).toUpperCase()} · {new Date(r.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} · {r.lines.length} ingredient(s)</summary>
                    {r.lines.map(l=><div className={s.row} key={l.ingredientId}><div><b>{l.name} · −{qty(l.amount)} {l.unit}</b>
                        <small>{qty(l.before)} → {qty(l.after)} {l.unit}</small></div>
                        {l.costPaise==null?"Cost unavailable":(l.costPaise/100).toLocaleString("en-IN",{style:"currency",currency:"INR"})}</div>)}
                </details></article>)}
                <div className={s.actions}><button disabled={!data.page} onClick={()=>load(data.page-1)}>Previous</button>
                Page {data.page+1}<button disabled={!data.more} onClick={()=>load(data.page+1)}>Next</button></div>
            </>}
        </dialog>
    </>;
}
