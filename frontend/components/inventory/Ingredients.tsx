"use client";
import {useRef,useState} from "react";
import {useAuth} from "@clerk/nextjs";
import s from "./Ingredients.module.css";

type Row={_id:string;name:string;category:string;unit:string;active:boolean;version:number};
const blank:Row={_id:"",name:"",category:"",unit:"g",active:true,version:0};
export default function Ingredients({outletId}:{outletId:string}){
    const {getToken}=useAuth();
    const modal=useRef<HTMLDialogElement>(null);
    const [rows,setRows]=useState<Row[]>([]);
    const [draft,edit]=useState<Row|null>(null);
    const [search,find]=useState("");
    const [archived,view]=useState(false);
    const [canEdit,allow]=useState(false);
    const [busy,lock]=useState(false);
    const [error,warn]=useState("");
    const [notice,notify]=useState("");
    const [confirming,confirm]=useState(false);
    const visible=rows.filter(r=>r.active!==archived&&(r.name+" "+r.category).toLowerCase().includes(search.trim().toLowerCase()));
    async function request(item?:Row){
        const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        const token=await getToken();
        if(!base||!token)throw Error("Check your sign-in and API settings.");
        const body=item?{name:item.name.trim(),category:item.category.trim(),...(item._id?
            {active:item.active,version:item.version}:{unit:item.unit})}:undefined;
        const r=await fetch(base+"/api/outlets/"+outletId+"/pos/ingredients"+(item?._id?"/"+item._id:""),{
            method:item?(item._id?"PATCH":"POST"):"GET",cache:"no-store",signal:AbortSignal.timeout(20000),
            headers:{Authorization:"Bearer "+token,...(item?{"Content-Type":"application/json"}:{})},
            body:body?JSON.stringify(body):undefined
        });
        const result=await r.json();
        if(!r.ok||result?.outletId!==outletId)throw Error(result?.message||"Unable to verify ingredients.");
        return result;
    }
    function reset(){edit(null);confirm(false);warn("");notify("");}
    async function load(item?:Row){
        if(busy)return;
        lock(true);warn("");notify("");
        let saved=false;
        try{
            if(item){
                await request(item);saved=true;reset();view(!item.active);find("");
                notify(item.name.trim()+" saved for all outlets.");
            }
            const result=await request();
            if(!Array.isArray(result.rows))throw Error("Unexpected ingredient list.");
            setRows(result.rows);allow(result.canEdit===true);
        }catch(e){
            if(!item||saved){setRows([]);allow(false);}
            warn(saved?"Saved. Refresh to reload the list.":e instanceof Error?e.message:"Refresh before retrying.");
        }finally{lock(false);}
    }
    return <>
        <button type="button" onClick={()=>{reset();view(false);find("");setRows([]);allow(false);modal.current?.showModal();void load();}}>Ingredients</button>
        <dialog className={s.box} ref={modal} aria-label="Ingredients" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.head}><div><h2>Ingredients</h2><small>Shared across all outlets in this business</small></div>
                <button type="button" disabled={busy} onClick={()=>modal.current?.close()}>Close</button></div>
            {notice&&<p role="status">{notice}</p>}
            {error&&<p role="alert">{error}</p>}
            {busy?<p role="status">Please wait…</p>:draft?
                <form onSubmit={e=>{e.preventDefault();void load(draft);}}>
                    {confirming?<><h3>{draft.active?"Restore":"Archive"} {draft.name}?</h3>
                        <p>This changes its availability across every outlet. The ingredient record is preserved.</p></>:<>
                        <h3>{draft._id?"Edit ingredient":"Add ingredient"}</h3>
                        <label>Ingredient name<input required maxLength={80} placeholder="Mozzarella Cheese" value={draft.name}
                            onChange={e=>edit({...draft,name:e.target.value})}/></label>
                        <label>Category<input required maxLength={40} list="ingredient-categories" placeholder="Dairy" value={draft.category}
                            onChange={e=>edit({...draft,category:e.target.value})}/></label>
                        <datalist id="ingredient-categories">{Array.from(new Set(["Dairy","Vegetables","Bakery","Sauces","Beverages","Packaging",...rows.map(x=>x.category)])).map(c=><option key={c} value={c}/>)}</datalist>
                        <label>Base unit<select disabled={!!draft._id} value={draft.unit} onChange={e=>edit({...draft,unit:e.target.value})}>
                            <option value="g">Grams (g)</option><option value="ml">Millilitres (ml)</option><option value="pcs">Pieces (pcs)</option>
                        </select></label>
                        <small>The base unit stays fixed after creation. Use grams for weight, millilitres for liquids and pieces for counted items.</small>
                    </>}
                    <div className={s.actions}><button type="button" onClick={reset}>Cancel</button>
                        <button type="submit" className={s.primary} disabled={!draft.name.trim()||!draft.category.trim()}>
                            {confirming?(draft.active?"Confirm restore":"Confirm archive"):"Save ingredient"}</button></div>
                </form>:<>
                    <div className={s.actions}>
                        <button aria-pressed={!archived} onClick={()=>view(false)}>Active ({rows.filter(x=>x.active).length})</button>
                        <button aria-pressed={archived} onClick={()=>view(true)}>Archived ({rows.filter(x=>!x.active).length})</button>
                        <button onClick={()=>load()}>Refresh</button>
                        {canEdit&&<button className={s.primary} onClick={()=>{reset();edit(blank);}}>+ Add ingredient</button>}
                    </div>
                    <input aria-label="Search ingredients" type="search" placeholder="Search names or categories" value={search} onChange={e=>find(e.target.value)}/>
                    {!error&&!canEdit&&<p>View only · Owners manage shared ingredients.</p>}
                    {!error&&!visible.length&&<p>{search?"No matches.":archived?"No archived ingredients.":"No active ingredients yet."}</p>}
                    {visible.map(r=><div className={s.item} key={r._id}>
                        <div><strong>{r.name}</strong><small>{r.category} · {r.unit}</small></div>
                        {canEdit&&<div className={s.actions}>
                            {r.active&&<button onClick={()=>{reset();edit(r);}}>Edit</button>}
                            <button onClick={()=>{reset();edit({...r,active:!r.active});confirm(true);}}>{r.active?"Archive":"Restore"}</button>
                        </div>}
                    </div>)}
                </>}
        </dialog>
    </>;
}
