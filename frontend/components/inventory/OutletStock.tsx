"use client";
import Adjustments from "./Adjustments";
import Movements from "./Movements";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./OutletStock.module.css";
type Row={
    id:string;name:string;unit:string;category:string;active:boolean;level:string;
    stock:null|{opening:number;balance:number;minimum:number;version:number;at:string};
};
const fmt=(n:number,u:string)=>(n/1000).toLocaleString("en-IN",{maximumFractionDigits:3})+" "+u;
const filters=["All","Not set","In stock","Low","Out of stock","Archived"];
function valid(text:string,unit:string){
    return /^\d{1,9}(\.\d{1,3})?$/.test(text)&&(unit!=="pcs"||Number.isInteger(Number(text)));
}
export default function OutletStock({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null);
    const [rows,setRows]=useState<Row[]>([]);
    const [row,edit]=useState<Row|null>(null);
    const [opening,setOpening]=useState("");
    const [minimum,setMinimum]=useState("");
    const [review,confirm]=useState(false);
    const [busy,lock]=useState(false);
    const [error,warn]=useState("");
    const [notice,notify]=useState("");
    const [owner,allow]=useState(false);
    const [filter,choose]=useState("All");
    const [search,find]=useState("");
    const match=(r:Row,f:string)=>f==="Archived"?!r.active:r.active&&(f==="All"||r.level===f);
    const visible=rows.filter(r=>match(r,filter)&&(r.name+" "+r.category).toLowerCase().includes(search.trim().toLowerCase()));
    function reset(){edit(null);confirm(false);warn("");notify("");}
    async function request(item?:Row){
        const token=await getToken();
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!token||!base)throw Error("Check your session and API settings.");
        const body=item?(item.stock?{minimum,version:item.stock.version}:{opening,minimum}):undefined;
        const r=await fetch(base+"/api/outlets/"+outletId+"/pos/stock"+(item?"/"+item.id:""),{
            method:item?(item.stock?"PATCH":"POST"):"GET",cache:"no-store",signal:AbortSignal.timeout(20000),
            headers:{Authorization:"Bearer "+token,...(item?{"Content-Type":"application/json"}:{})},
            body:body?JSON.stringify(body):undefined
        });
        const data=await r.json();
        if(!r.ok||data?.outletId!==outletId||(item&&data.ingredientId!==item.id))throw Error(data?.message||"Could not verify outlet stock.");
        return data;
    }
    async function load(item?:Row){
        if(busy)return;
        lock(true);warn("");notify("");
        let saved=false;
        try{
            if(item){
                await request(item);saved=true;reset();choose("All");find("");
                notify(item.name+" saved for "+outletName+".");
            }
            const result=await request();
            if(!Array.isArray(result.rows))throw Error("Unexpected stock response.");
            setRows(result.rows);allow(result.canEdit===true);
        }catch(e){
            if(!item||saved){setRows([]);allow(false);}
            warn(saved?"Saved. Refresh to reload balances.":e instanceof Error?e.message:"Refresh before retrying.");
        }finally{lock(false);}
    }
    const ok=row&&valid(minimum,row.unit)&&(row.stock!==null||valid(opening,row.unit));
    return <>
        <button type="button" onClick={()=>{reset();choose("All");find("");setRows([]);allow(false);dialog.current?.showModal();void load();}}>Outlet stock</button>
        <dialog className={s.box} ref={dialog} aria-label="Outlet stock" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Outlet stock</h2><small>{outletName}</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            {error&&<p role="alert">{error}</p>}
            {notice&&<p role="status">{notice}</p>}
            {busy?<p role="status">Please wait…</p>:row?
                <form onSubmit={e=>{e.preventDefault();if(!ok)return;if(!review){confirm(true);return;}void load(row);}}>
                    <h3>{row.name} · {row.unit}</h3>
                    {row.stock?<p>On hand <b>{fmt(row.stock.balance,row.unit)}</b> · Opened with {fmt(row.stock.opening,row.unit)} on {new Date(row.stock.at).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p>:
                        <label>Opening stock ({row.unit})<input required disabled={review} value={opening} inputMode={row.unit==="pcs"?"numeric":"decimal"} onChange={e=>setOpening(e.target.value)}/></label>}
                    <label>Low-stock minimum ({row.unit})<input required disabled={review} value={minimum} inputMode={row.unit==="pcs"?"numeric":"decimal"} onChange={e=>setMinimum(e.target.value)}/></label>
                    <small>{row.unit==="pcs"?"Use whole pieces.":"Use up to three decimal places."} Enter zero or more without commas. Stock at or below the minimum triggers a warning.</small>
                    {review&&<p>{row.stock?"Only the minimum will change.":"Opening stock can be set only once."} Confirm these figures for <b>{outletName}</b>.</p>}
                    <div className={s.actions}>
                        <button type="button" onClick={()=>review?confirm(false):reset()}>{review?"Go back":"Cancel"}</button>
                        <button type="submit" className={s.primary} disabled={!ok}>{review?(row.stock?"Save minimum":"Confirm opening stock"):"Review"}</button>
                    </div>
                </form>:<>
                    <div className={s.actions}><Movements outletId={outletId} outletName={outletName} /><Adjustments outletId={outletId} outletName={outletName} reload={()=>void load()} /></div><div className={s.actions}>{filters.map(f=><button key={f} aria-pressed={filter===f} onClick={()=>choose(f)}>{f} ({rows.filter(r=>match(r,f)).length})</button>)}</div>
                    <div className={s.actions}><input type="search" placeholder="Search ingredients or categories" aria-label="Search ingredients" value={search} onChange={e=>find(e.target.value)}/>
                        <button onClick={()=>load()}>Refresh</button></div>
                    {!error&&!owner&&<small>View only · Owners set opening balances and minimums.</small>}
                    {!error&&!visible.length&&<p>No ingredients in this view.</p>}
                    {visible.map(r=><div className={s.item} key={r.id}>
                        <div><strong>{r.name}</strong><small>{r.category} · {r.unit}</small></div>
                        <div><strong>{r.stock?fmt(r.stock.balance,r.unit):"—"}</strong><small>Min {r.stock?fmt(r.stock.minimum,r.unit):"—"}</small></div>
                        <span data-level={r.level}>{r.level}</span>
                        {owner&&r.active?<button onClick={()=>{reset();edit(r);setOpening("");setMinimum(r.stock?String(r.stock.minimum/1000):"");}}>{r.stock?"Edit minimum":"Set opening"}</button>:
                            <small>{r.active?"View only":"Archived"}</small>}
                    </div>)}
                    <small>Open Kitchen deductions to check automatic stock settings and movement history.</small>
                </>}
        </dialog>
    </>;
}
