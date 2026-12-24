"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Recipes.module.css";

type Detail={total:number|null;rows:{ingredientId:string;name:string;amount:number;unit:string;paise:number|null;status:string}[]};
type Choice={groupId:string;optionId:string;group:string;option:string;version:number;detail:Detail|null};
type Data={owner:boolean;rows:Choice[];items:{id:string;name:string;unit:string}[]};
const blank=()=>({id:"",qty:""});
const money=(p:number|null)=>p===null?"Cost unavailable":(p/100).toLocaleString("en-IN",{style:"currency",currency:"INR"});
function Summary({detail,title="Estimated cost per portion"}:{detail:Detail;title?:string}){
    return <section>
        {detail.rows.map(r=><div className={s.row} key={r.ingredientId}>
            <div>{r.name} · {r.amount/1000} {r.unit}{r.status&&<small>{r.status}</small>}</div>
            <b>{money(r.paise)}</b></div>)}
        <div className={s.row}><strong>{title}</strong><strong>{money(detail.total)}</strong></div>
        {detail.total===null&&<small>Check ingredient status, stock and purchase values at this outlet.</small>}
    </section>;
}
export default function AddonMappings({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth(),dialog=useRef<HTMLDialogElement>(null);
    const [data,set]=useState<Data|null>(null),[target,select]=useState<Choice|null>(null);
    const [count,setCount]=useState("1"),[portions,setPortions]=useState("1"),[scaled,scale]=useState<Detail|null>(null);
    const [busy,lock]=useState(false),[error,warn]=useState(""),[notice,tell]=useState("");
    const [search,find]=useState(""),[draft,edit]=useState([blank()]),[preview,review]=useState<Detail|null>(null);
    async function api(path=""){
        const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!token||!base)throw Error("Check your session and API settings.");
        const response=await fetch(base+"/api/outlets/"+outletId+"/pos/addon-mappings"+path,{
            method:path?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
            cache:"no-store",signal:AbortSignal.timeout(25000),
            body:path?JSON.stringify({groupId:target?.groupId,optionId:target?.optionId,version:target?.version,lines:draft,count:Number(count),portions:Number(portions)}):undefined
        });
        const result=await response.json();
        if(!response.ok||result.outletId!==outletId)throw Error(result.message||"Could not verify outlet.");
        return result;
    }
    function reset(){setCount("1");setPortions("1");scale(null);select(null);review(null);warn("");tell("");}
    async function run(path=""){
        if(busy)return;
        lock(true);warn("");tell("");
        let saved=false;
        try{
            if(path==="/preview"){const result=await api(path);review(result.detail);scale(result.scaled);return;}
            if(path==="/save"){await api(path);saved=true;reset();tell("Mapping saved for all outlets. Stock unchanged.");}
            set(await api());
        }catch(e){
            if(saved||!path)set(null);
            warn((e instanceof Error?e.message:"Request failed.")+(path==="/save"&&!saved?" Reopen Add-on mappings to verify before retrying.":""));
        }finally{lock(false);dialog.current?.scrollTo(0,0);}
    }
    const visible=data?.rows.filter(r=>(r.group+" "+r.option).toLowerCase().includes(search.trim().toLowerCase()))??[];
    function update(i:number,patch:Partial<ReturnType<typeof blank>>){
        edit(draft.map((l,j)=>i===j?{...l,...patch}:l));
    }
    return <>
        <button type="button" onClick={()=>{reset();set(null);find("");dialog.current?.showModal();void run();}}>Add-on mappings</button>
        <dialog className={s.box} aria-label="Add-on mappings" ref={dialog} onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Add-on mappings</h2><small>Cost estimates for {outletName}</small></div>
            <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            <p>Each mapping applies to one portion wherever this option is used across the business. Saving leaves stock unchanged.</p>
            {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
            {busy?<p>Loading…</p>:!data?<button onClick={()=>run()}>Retry</button>:target?
                <div><h3>{target.group} · {target.option}</h3>
                {preview?<><Summary detail={preview}/>
                    {scaled&&(Number(count)>1||Number(portions)>1)&&<>
                        <h3>Preview only · {count} items × {portions} portions each</h3>
                        <Summary detail={scaled} title="Total add-on cost"/>
                    </>}
                    <p>Only the single portion is saved. This estimate excludes the base recipe.</p><div className={s.actions}>
                    <button onClick={()=>review(null)}>Go back</button>
                    <button className={s.primary} onClick={()=>run("/save")}>Save mapping</button>
                </div></>:<>
                    <p>Enter quantities for one add-on portion. Use whole pieces or up to three decimals for grams and millilitres.</p>
                    {draft.map((l,i)=>{
                        const item=data.items.find(x=>x.id===l.id);
                        return <div key={i} className={s.part}>
                            <label>Ingredient {i+1}<select value={l.id} onChange={e=>update(i,{id:e.target.value,qty:""})}>
                                <option value="">Choose ingredient</option>
                                {l.id&&!item&&<option value={l.id}>{target.detail?.rows.find(x=>x.ingredientId===l.id)?.name} (inactive)</option>}
                                {data.items.map(x=><option key={x.id} value={x.id} disabled={draft.some((d,j)=>j!==i&&d.id===x.id)}>{x.name}</option>)}
                            </select></label>
                            <label>Quantity {item&&"("+item.unit+")"}<input inputMode={item?.unit==="pcs"?"numeric":"decimal"} value={l.qty} onChange={e=>update(i,{qty:e.target.value})}/></label>
                            <button disabled={draft.length===1} onClick={()=>edit(draft.filter((_,j)=>j!==i))}>Remove</button>
                        </div>;
                    })}
                    <section>
                        <b>Optional quantity preview</b>
                        <div className={s.actions}>
                            <label>Items <input type="number" min="1" max="99" value={count} onChange={e=>setCount(e.target.value)}/></label>
                            <label>Portions per item <input type="number" min="1" max="99" value={portions} onChange={e=>setPortions(e.target.value)}/></label>
                        </div>
                        <small>For cost estimates only. POS portion limits still apply at checkout.</small>
                    </section>
                    <div className={s.actions}>
                        <button disabled={draft.length>=60||data.items.every(x=>draft.some(d=>d.id===x.id))} onClick={()=>edit([...draft,blank()])}>+ Add ingredient</button>
                        <button onClick={reset}>Cancel</button>
                        <button className={s.primary} disabled={draft.some(d=>!d.qty||!data.items.some(x=>x.id===d.id))} onClick={()=>run("/preview")}>Review mapping</button>
                    </div>
                </>}</div>:<>
                <div className={s.actions}><input type="search" aria-label="Search group or option" placeholder="Search group or option" value={search} onChange={e=>find(e.target.value)}/>
                <button onClick={()=>run()}>Refresh</button></div>
                {!data.owner&&<small>View only · Owners manage mappings.</small>}
                {!data.items.length&&<p>Add an active ingredient to start.</p>}
                {!visible.length&&<p>No matching active add-on options.</p>}
                {visible.map(r=><article key={r.groupId+":"+r.optionId}>
                    <div className={s.row}><b>{r.group} · {r.option}</b>
                    {data.owner&&<button disabled={!data.items.length} onClick={()=>{
                        reset();select(r);edit(r.detail?.rows.map(l=>({id:l.ingredientId,qty:String(l.amount/1000)}))??[blank()]);
                        dialog.current?.scrollTo(0,0);
                    }}>{r.detail?"Edit mapping":"Create mapping"}</button>}</div>
                    {r.detail?<details><summary>{r.detail.rows.length} {r.detail.rows.length===1?"ingredient":"ingredients"} · {money(r.detail.total)}</summary><Summary detail={r.detail}/></details>:<small>No mapping yet</small>}
                </article>)}
            </>}
        </dialog>
    </>;
}
