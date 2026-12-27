"use client";
import SupplierPayments,{Terms,blankTerms,paidNow,type Statement} from "./SupplierPayments";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Purchases.module.css";
type Vendor={_id:string;name:string;phone:string;active:boolean;version:number};
type Row={ingredientId:string;name:string;unit:string;balance:number;version:number;valuePaise?:number};
type Bill={state:string;outstanding:number|null;due:string;_id:string;invoice:string;supplier:string;createdAt:string;total:number;lines:{
    ingredientId:string;name:string;unit:string;before:number;after:number;added:number;cost:number;valuePaise:number;
}[]};
type Data={owner:boolean;rows:Row[];suppliers:Vendor[];history:Bill[];page:number;more:boolean};
type Draft={id:string;qty:string;total:string;prior:string};
const blank=():Draft=>({id:"",qty:"",total:"",prior:""});
const empty:Vendor={_id:"",name:"",phone:"",version:0,active:true};
const cash=(n:number)=>"₹"+(n/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const avg=(v:number,q:number,u:string)=>"₹"+(v*10/q).toLocaleString("en-IN",{maximumFractionDigits:6,minimumFractionDigits:2})+"/"+u;
const cost=(x:string)=>/^\d{1,8}(\.\d{1,2})?$/.test(x)?Math.round(Number(x)*100):NaN;
export default function Purchases({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth(),dialog=useRef<HTMLDialogElement>(null);
    const [data,set]=useState<Data|null>(null),[busy,lock]=useState(false),[error,warn]=useState(""),[notice,tell]=useState("");
    const [tab,show]=useState("History"),[vendor,edit]=useState(empty),[supplierId,pick]=useState(""),[invoice,refNo]=useState("");
    const [lines,change]=useState([blank()]),[review,confirm]=useState(false);
    const [terms,setTerms]=useState(blankTerms),[statement,setStatement]=useState<Statement|null>(null);
    const [working,setWorking]=useState(false),pending=useRef(false);
    async function statementAction(body?:unknown){
        if(pending.current)return false;
        pending.current=true;setWorking(true);warn("");tell("");
        try{
            if(body)await api("/statement",body);
            setStatement(await api("/statement"));
            if(body)tell("Invoice updated. Check payment history.");
            return true;
        }catch(e){
            warn((e instanceof Error?e.message:"Update unavailable.")+" Refresh and verify history before retrying.");
            return false;
        }finally{pending.current=false;setWorking(false);dialog.current?.scrollTo(0,0);}
    }
    async function api(path:string,body?:unknown){
        const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
        if(!base||!token)throw Error("Check API settings and sign in again.");
        const r=await fetch(base+"/api/outlets/"+outletId+"/pos/purchases"+path,{
            method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
            cache:"no-store",signal:AbortSignal.timeout(35000),body:body?JSON.stringify(body):undefined
        });
        const result=await r.json();
        if(!r.ok||result.outletId!==outletId)throw Error(result.message||"Unable to verify this outlet.");
        return result;
    }
    function reset(){setTerms(blankTerms);edit(empty);pick("");refNo("");change([blank()]);confirm(false);}
    async function load(page=0,body?:unknown){
        if(busy)return;
        lock(true);warn("");tell("");
        let saved=false;
        try{
            if(body){
                const result=await api(tab==="Suppliers"?"/suppliers":"",body);
                saved=true;reset();
                if(result.invoice)show("History");
                tell(result.invoice?"Invoice "+result.invoice+" recorded. Stock updated.":"Supplier saved.");
            }
            set(await api("?page="+page));reset();
        }catch(e){
            if(saved||!body)set(null);
            warn((e instanceof Error?e.message:"Request failed.")+(body&&!saved?" Check saved records before retrying.":""));
        }finally{lock(false);}
    }
    const active=data?.suppliers.filter(v=>v.active)??[];
    const draft=lines.map(l=>{
        const row=data?.rows.find(x=>x.ingredientId===l.id);
        const need=row&&row.balance>0&&row.valuePaise==null;
        const valid=row&&/^\d{1,9}(\.\d{1,3})?$/.test(l.qty)&&Number(l.qty)>0&&(row.unit!=="pcs"||Number.isInteger(Number(l.qty)))&&cost(l.total)>0&&(!need||cost(l.prior)>=0);
        return {...l,row,need,valid,version:row?.version};
    });
    const sum=draft.reduce((a,l)=>a+(cost(l.total)||0),0);
    const paid=paidNow(terms,sum);
    const ok=(terms.kind==="terms"||paid>0&&paid<=sum)&&supplierId&&/^[a-zA-Z0-9][a-zA-Z0-9/._-]{0,47}$/.test(invoice.trim())&&draft.every(l=>l.valid)&&new Set(lines.map(l=>l.id)).size===lines.length;
    function update(i:number,d:Partial<Draft>){change(lines.map((l,j)=>i===j?{...l,...d}:l));}
    return <>
    <button type="button" onClick={()=>{reset();set(null);show("History");dialog.current?.showModal();void load();}}>Purchases</button>
    <dialog ref={dialog} className={s.box} aria-label="Purchases" onCancel={e=>{if(busy||working)e.preventDefault();}}>
        <div className={s.head}><div><h2>Purchases</h2><small>{outletName} · IST</small></div>
        <button disabled={busy||working} onClick={()=>dialog.current?.close()}>Close</button></div>
        {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
        {busy?<p>Loading…</p>:!data?<button onClick={()=>load()}>Retry</button>:<>
        <div className={s.actions}>{["History","Suppliers","Supplier payments",...(data.owner?["New purchase"]:[])].map(t=>
            <button key={t} disabled={working} aria-pressed={tab===t} onClick={()=>{if(t==="Supplier payments"){setStatement(null);void statementAction();}show(t);warn("");tell("");confirm(false);}}>{t}</button>)}
            {tab==="History"&&<button onClick={()=>{reset();void load();}}>Refresh & clear draft</button>}</div>
        {tab==="Supplier payments"?<fieldset disabled={working}>
            {working&&<p>Updating statement…</p>}
            {statement?<SupplierPayments report={statement} vendors={data.suppliers} owner={data.owner} save={statementAction} outlet={outletName}/>:!working&&<button onClick={()=>statementAction()}>Reload statement</button>}
        </fieldset>:tab==="History"?<>
            {!data.history.length&&<p>No purchases recorded here yet.</p>}
            {data.history.map(b=><details key={b._id}><summary><b>{b.invoice} · {b.supplier} · {cash(b.total)}</b> · <strong style={{color:b.state==="Overdue"?"#ae1d1d":undefined}}>{b.state}{b.outstanding?" · "+cash(b.outstanding)+" due "+b.due:""}</strong> · {new Date(b.createdAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</summary>
            {b.lines.map(l=><p key={l.ingredientId}>{l.name} · +{l.added/1000} {l.unit} for {cash(l.cost)}<br/>
                {l.before/1000} → {l.after/1000} {l.unit} · Average {avg(l.valuePaise,l.after,l.unit)}</p>)}</details>)}
            <div className={s.actions}><button disabled={!data.page} onClick={()=>load(data.page-1)}>Previous</button>Page {data.page+1}<button disabled={!data.more} onClick={()=>load(data.page+1)}>Next</button></div>
        </>:tab==="Suppliers"?<>
            <p>Suppliers are shared across this business. Editing or archiving affects all outlets.</p>
            {data.owner&&<form onSubmit={e=>{e.preventDefault();void load(0,{...vendor,id:vendor._id||undefined});}}>
                <h3>{vendor._id?"Edit supplier":"Add supplier"}</h3>
                <label>Supplier name<input required minLength={2} maxLength={80} value={vendor.name} onChange={e=>edit({...vendor,name:e.target.value})}/></label>
                <label>Phone (optional)<input type="tel" maxLength={22} value={vendor.phone} onChange={e=>edit({...vendor,phone:e.target.value})}/></label>
                {vendor._id&&<label><input type="checkbox" checked={vendor.active} onChange={e=>edit({...vendor,active:e.target.checked})}/> Active</label>}
                <button className={s.primary}>Save supplier</button> <button type="button" onClick={()=>edit(empty)}>Clear</button>
            </form>}
            {data.suppliers.map(v=><div key={v._id} className={s.head}><b>{v.name} · {v.active?"Active":"Archived"}</b>{v.phone}
                {data.owner&&<button onClick={()=>{edit(v);dialog.current?.scrollTo(0,0);}}>Edit</button>}</div>)}
        </>:!active.length?<p>Add an active supplier first.</p>:!data.rows.length?<p>Set opening stock for this outlet first.</p>:
        <form onSubmit={e=>{e.preventDefault();if(!ok)return;if(!review){confirm(true);return;}
            void load(0,{supplierId,invoice,settlement:terms,lines:lines.map((l,i)=>({...l,version:draft[i].version}))});}}>
            <fieldset disabled={review}>
            <label>Supplier<select required value={supplierId} onChange={e=>pick(e.target.value)}><option value="">Choose supplier</option>{active.map(v=><option value={v._id} key={v._id}>{v.name}</option>)}</select></label>
            <label>Invoice number<input required maxLength={48} value={invoice} onChange={e=>refNo(e.target.value)}/></label>
            <small>Use letters, digits, / . _ or - . Only ingredients with opening stock appear.</small>
            {draft.map((l,i)=><section key={i}>
                <label>Ingredient {i+1}<select value={l.id} onChange={e=>update(i,{...blank(),id:e.target.value})}><option value="">Choose ingredient</option>
                {data.rows.map(r=><option key={r.ingredientId} value={r.ingredientId} disabled={lines.some((x,j)=>i!==j&&x.id===r.ingredientId)}>{r.name} ({r.unit})</option>)}</select></label>
                {l.row&&<>
                    <label>Received ({l.row.unit})<input inputMode="decimal" value={l.qty} onChange={e=>update(i,{qty:e.target.value})}/></label>
                    <label>Line total (₹) for all units received<input inputMode="decimal" value={l.total} onChange={e=>update(i,{total:e.target.value})}/></label>
                    {l.need&&<label>Cost of all {l.row.balance/1000} {l.row.unit} already on hand (₹)<input inputMode="decimal" value={l.prior} onChange={e=>update(i,{prior:e.target.value})}/><small>One-time valuation. Excluded from this invoice.</small></label>}
                    {l.valid&&<p>{l.row.balance/1000} → {(l.row.balance+Math.round(Number(l.qty)*1000))/1000} {l.row.unit} · Average {avg((l.row.valuePaise??(l.need?cost(l.prior):0))+cost(l.total),l.row.balance+Math.round(Number(l.qty)*1000),l.row.unit)}</p>}
                </>}
                {lines.length>1&&<button type="button" onClick={()=>change(lines.filter((_,j)=>i!==j))}>Remove</button>}
            </section>)}
            {!review&&<button type="button" disabled={lines.length>=Math.min(30,data.rows.length)} onClick={()=>change([...lines,blank()])}>+ Add ingredient</button>}
            <Terms value={terms} total={sum} onChange={setTerms}/>
            </fieldset>
            <h3>Invoice total · {cash(sum)}</h3>
            {review&&<p>Confirm delivery at <b>{outletName}</b>. Paid {cash(paid)} · Outstanding {cash(sum-paid)}. This updates stock immediately and cannot be edited here.</p>}
            <div className={s.actions}>{review&&<button type="button" onClick={()=>confirm(false)}>Go back</button>}
            <button className={s.primary} disabled={!ok}>{review?"Confirm purchase":"Review purchase"}</button></div>
        </form>}
        </>}
    </dialog></>;
}
