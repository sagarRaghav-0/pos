"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useAuth} from "@clerk/nextjs";
import {makeLine,money,loadMenu,type Menu,type Line} from "./menu";
import {requestRules,type RuleData} from "./RuleEditor";
import s from "./OrderHistory.module.css";
export type Claim={id:string;token:string;reference:string};
type Mode="Dine-in"|"Takeaway"|"Home delivery";
export type HoldDraft={
    mode:Mode;table:string;name:string;phone:string;address:string;fee:number;
    discountMode:"Percent"|"Fixed";discount:number;version:number;
    lines:Pick<Line,"quantity"|"choices"|"productId"|"variantId">[];
};
type Row={_id:string;label:string;table:string;mode:Mode;revision:number;estimate:number;busy:boolean;items:string[];savedAt:string};
type Props={
    outletId:string;claim:Claim|null;locked:boolean;draft:HoldDraft|null;empty:boolean;
    clear:(message:string)=>void;
    resume:(claim:Claim,draft:HoldDraft,lines:Line[],menu:Menu,policy:RuleData)=>void;
};
export default function HeldOrders({outletId,claim,locked,draft,empty,clear,resume}:Props){
    const {getToken}=useAuth();
    const token=useRef(getToken);
    useEffect(()=>{token.current=getToken;},[getToken]);
    const dialog=useRef<HTMLDialogElement>(null);
    const [page,show]=useState<"save"|"list"|"release">("list");
    const [label,setLabel]=useState(claim?.reference??"");
    const [rows,setRows]=useState<Row[]|null>(null);
    const [remove,confirm]=useState("");
    const [busy,setBusy]=useState(false);
    const [error,warn]=useState("");
    const [issue,notify]=useState("");
    const pending=useRef(false);
    const id=useRef("");
    const seq=useRef(0);
    const request=useCallback(async(path:string,body?:object)=>{
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        const auth=await token.current();
        if(!auth||!base)throw Error("Check your sign-in and API settings.");
        const response=await fetch(base+"/api/outlets/"+outletId+"/pos/"+path,{
            cache:"no-store",method:body?"POST":"GET",signal:AbortSignal.timeout(15000),
            headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},
            body:body?JSON.stringify(body):undefined
        });
        const data=await response.json();
        if(!response.ok||data.outletId!==outletId)throw Error(data.message||"Refresh held orders.");
        return data;
    },[outletId]);
    const refresh=useCallback(async()=>{
        const key=++seq.current;
        try{
            const data=await request("holds");
            if(key===seq.current)setRows(data.rows);
        }catch{if(key===seq.current)setRows(null);}
    },[request]);
    useEffect(()=>{
        seq.current++; // Invalidate any response from the previous outlet.
        const initial=setTimeout(()=>void refresh(),0);
        const timer=setInterval(()=>{if(!document.hidden)void refresh();},30000);
        return ()=>{clearTimeout(initial);clearInterval(timer);};
    },[refresh]);
    useEffect(()=>{
        if(!claim)return;
        let live=true;
        const timer=setInterval(()=>{
            void request("holds/renew",{claim}).then(()=>{if(live)notify("");})
                .catch(()=>{if(live)notify("Reservation unconfirmed. Check your connection. If it expired, reload held orders.");});
        },25000);
        return ()=>{live=false;clearInterval(timer);};
    },[request,claim]);
    function open(next:typeof page){
        show(next);warn("");confirm("");
        if(next==="list")void refresh();
        dialog.current?.showModal();
    }
    async function act(fn:()=>Promise<void>){
        if(pending.current||locked)return;
        pending.current=true;setBusy(true);warn("");
        try{await fn();}catch(e){warn((e instanceof Error?e.message:"Request unconfirmed.")+" Check held orders before retrying.");}
        finally{pending.current=false;setBusy(false);void refresh();}
    }
    function finish(message:string){
        id.current="";setLabel("");notify("");dialog.current?.close();clear(message);
    }
    async function save(){
        if(!draft)return;
        id.current=claim?.id||id.current||crypto.randomUUID();
        const result=await request("hold-cart",{id:id.current,label,draft,claim:claim??undefined});
        if(result.id!==id.current)throw Error("Save unconfirmed.");
        finish("Order held · "+(label.trim()||result.id.slice(0,8).toUpperCase()));
    }
    async function restore(row:Row){
        if(!empty||claim)return;
        const signal=AbortSignal.timeout(18000);
        const [menu,policy]=await Promise.all([loadMenu(outletId,()=>token.current(),signal),
            requestRules(outletId,()=>token.current(),undefined,signal)]);
        const data=await request("holds/resume",{id:row._id,revision:row.revision});
        try{
            const saved:HoldDraft=data.draft;
            const lines=saved.lines.map(l=>{
                const product=menu.products.find(p=>p.productId===l.productId);
                const line=product&&makeLine(product,l.variantId,l.choices);
                if(!line)throw Error("A saved item, size or topping is unavailable. The saved cart is unchanged.");
                return {...line,quantity:l.quantity};
            });
            id.current="";setLabel(data.label);notify("");
            resume({...data.claim,reference:data.label},saved,lines,menu,policy);
            dialog.current?.close();
        }catch(e){
            await request("holds/release",{claim:data.claim});throw e;
        }
    }
    return <div className="my-2">
        <button type="button" className={s.launch} disabled={locked||busy||!draft} onClick={()=>open("save")}>
            {claim?"Save back to holds":"Hold order"}</button>
        <button type="button" className={s.launch} disabled={locked||busy} onClick={()=>open("list")}>
            Held orders ({rows?.length??"…"})</button>
        {claim&&<div className="rounded-xl bg-amber-50 p-3 text-sm">
            Resumed · Current prices apply. Save back before leaving to keep changes.
            <button type="button" className={s.launch} disabled={locked||busy} onClick={()=>open("release")}>Return unchanged</button>
            {issue&&<p role="alert">{issue}</p>}
        </div>}
        <dialog ref={dialog} className={s.box} aria-label="Held orders" onCancel={e=>{if(busy)e.preventDefault();}}>
            <header><h2 className="font-anton">{page==="save"?"Hold order":page==="release"?"Return to held orders":"Held orders"}</h2>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></header>
            {error&&<p role="alert">{error}</p>}
            {page==="save"?<>
                <label>Reference or customer name (optional)<input maxLength={64} value={label} disabled={busy}
                    placeholder="e.g. Table 15" onChange={e=>setLabel(e.target.value)}/></label>
                <p>Save this cart and clear billing. Nothing will be sent to the kitchen.</p>
                <button className={s.primary} disabled={busy||!draft} onClick={()=>act(save)}>Confirm hold</button>
            </>:page==="release"?<>
                <p>Discard changes since resuming? The last saved cart will be available again.</p>
                <button className={s.primary} disabled={busy} onClick={()=>act(async()=>{
                    await request("holds/release",{claim});finish("Original hold restored");
                })}>Discard changes and return</button>
            </>:<>
                <button disabled={busy} onClick={()=>void refresh()}>Refresh</button>
                {(!empty||claim)&&<p>Hold or clear the current cart and its details before resuming another.</p>}
                {!rows?<p>Held orders unavailable or loading. Try Refresh.</p>:!rows.length?<p>No held orders here.</p>:
                    rows.map(r=><article className="my-3 rounded-xl border border-border bg-white p-4" key={r._id}>
                        <header><strong>{r.label||"#"+r._id.slice(0,8).toUpperCase()} · {r.mode} {r.table}</strong>
                            <b>{money(r.estimate)} estimate</b></header>
                        <small>{new Date(r.savedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>
                        {r.items.map((x,i)=><div key={i}>{x}</div>)}
                        {r.busy?<p>In use · #{r._id.slice(0,8).toUpperCase()}</p>:<footer>
                            <button className={s.primary} disabled={busy||!empty||!!claim} onClick={()=>act(()=>restore(r))}>Resume</button>
                            {remove===r._id?<div><button disabled={busy} onClick={()=>confirm("")}>Keep</button>
                                <button disabled={busy} onClick={()=>act(async()=>{
                                    await request("holds/delete",{id:r._id,revision:r.revision});confirm("");await refresh();
                                })}>Confirm deletion</button></div>:
                            <button disabled={busy} onClick={()=>confirm(r._id)}>Delete</button>}
                        </footer>}
                    </article>)}
            </>}
            {busy&&<p role="status">Please wait…</p>}
        </dialog>
    </div>;
}
