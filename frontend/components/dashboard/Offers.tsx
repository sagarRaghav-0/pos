"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import {loadMenu,money,type Menu} from "../pos/menu";
import s from "./Expenses.module.css";

const weekdays=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
type Rule={code:string;kind:string;value:number;minimum:number;cap:number;target:string;item:string;second:string;
    start:string;end:string;from:string;until:string;days:number[];first:boolean;limit:number;perCustomer:number;enabled:boolean;archived?:boolean;codes?:string[]};
type Report=Rule & {net:number;orders:number;gross:number|null;savings:number;active:boolean};
function describe(p:Rule,menu:Menu|null){
    const name=(id:string)=>menu?.products.find(x=>x.productId===id)?.name??"Unavailable product";
    const target=p.target==="Product"?name(p.item):p.target==="Category"?menu?.categories.find(x=>x.categoryId===p.item)?.name??"Unavailable category":"All items";
    if(p.kind==="Combo")return target+" + "+name(p.second)+" for "+money(p.value);
    return (p.kind==="Percent"?p.value/100+"% off":p.kind==="Fixed"?money(p.value)+" off":"Buy one get one")+" · "+target;
}
async function request(outletId:string,token:string|null,body:object){
    const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
    if(!base||!token)throw Error("Check your connection and sign in again.");
    const res=await fetch(base+"/api/outlets/"+outletId+"/pos/offers",{method:"POST",cache:"no-store",
        signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
    const result=await res.json();
    if(!res.ok||result.outletId!==outletId)throw Error(result.message||"Unable to verify offers.");
    return result;
}
export function Coupon({menu,code,change}:{menu:Menu;code:string;change:(v:string)=>void}){
    const {getToken}=useAuth();
    const [rows,set]=useState<Rule[]>([]),[hint,tell]=useState("");
    async function list(){
        if(rows.length){set([]);tell("");return;}
        tell("Checking…");
        try{
            const data=await request(menu.outletId,await getToken(),{op:"list"});
            set(data.rows);tell(data.rows.length?"Choose a code, then review eligibility.":"No offers running now.");
        }catch{set([]);tell("Unable to load offers.");}
    }
    return <div className="mb-3 rounded-xl border border-border p-3">
        <div className="flex justify-between gap-2"><strong>Coupon</strong><button type="button" className="font-bold text-tomato" onClick={list}>{rows.length?"Hide offers":"Browse offers"}</button></div>
        <div className="flex items-center gap-2"><input className="mt-2 min-w-0 flex-1 rounded-lg border p-2" aria-label="Coupon code" placeholder="Enter code" value={code} maxLength={24}
            onChange={e=>change(e.target.value.trim().toUpperCase())}/>{code&&<button type="button" onClick={()=>change("")}>Clear</button>}</div>
        <small>{hint}</small>
        <div style={{maxHeight:210,overflowY:"auto"}}>{rows.map(p=><button type="button" className="block w-full border-t py-2 text-left" key={p.code} onClick={()=>{change(p.code);set([]);tell("");}}>
            <b>{p.code}</b> · {describe(p,menu)}<br/><small>Min {money(p.minimum)} {p.cap?" · Max "+money(p.cap):""}
            {p.first?" · First order":p.perCustomer?" · Link customer":""}</small></button>)}</div>
        {code&&<small>Review order to apply. Clear the coupon to hold this cart or use a manual discount.</small>}
    </div>;
}
type EventRow={version:number;at:string;by:string;action:string;sourceCode?:string;before?:Rule;after:Rule};
function terms(r:Rule,menu:Menu|null){
    return [r.code,describe(r,menu),r.archived?"Archived":r.enabled?"Enabled":"Paused",
        "Min "+money(r.minimum),"Cap "+(r.cap?money(r.cap):"—"),"Uses "+(r.limit||"∞"),"Per customer "+(r.perCustomer||"∞"),
        r.first?"First order only":"All orders",(r.start||"Any date")+" – "+(r.end||"No expiry"),
        r.days.map(d=>weekdays[d]).join(", "),r.from?r.from+" – "+r.until:"All day"].join(" · ");
}
function History({outletId,code,menu}:{outletId:string;code:string;menu:Menu|null}){
    const {getToken}=useAuth();
    const [events,set]=useState<EventRow[]>([]),[more,next]=useState(true),[busy,wait]=useState(false),[error,warn]=useState("");
    async function load(){
        if(busy)return;
        wait(true);warn("");
        try{
            const r=await request(outletId,await getToken(),{op:"history",code,before:events[events.length-1]?.version});
            set([...events,...r.events]);next(r.more);
        }catch(e){warn(e instanceof Error?e.message:"History unavailable.");}finally{wait(false);}
    }
    return <div>
        {events.map(e=><article key={e.version} className={s.card}>
            <b>{{create:"Created",edit:"Edited",duplicate:"Copied from "+e.sourceCode,archive:"Archived",restore:"Restored",toggle:e.after.enabled?"Enabled":"Paused"}[e.action]}</b>
            <small>{new Date(e.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST · {e.by}</small>
            {e.before&&<p><b>Before</b> · {terms(e.before,menu)}</p>}
            <p><b>After</b> · {terms(e.after,menu)}</p>
        </article>)}
        {!events.length&&!more&&<p>No changes recorded since history was introduced.</p>}
        {more&&<button disabled={busy} onClick={load}>{busy?"Loading…":events.length?"Older changes":"History"}</button>}
        {error&&<p role="alert">{error}</p>}
    </div>;
}
const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
export default function Offers({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth(),box=useRef<HTMLDialogElement>(null),pending=useRef(false);
    const [rows,set]=useState<Report[]>([]),[version,rev]=useState(-1),[menu,catalog]=useState<Menu|null>(null);
    const [busy,wait]=useState(false),[error,warn]=useState(""),[message,tell]=useState("");
    const [adding,form]=useState(false),[kind,choose]=useState("Percent"),[target,scope]=useState("All");
    const [from,start]=useState(today().slice(0,8)+"01"),[to,end]=useState(today());
    const [source,pick]=useState<Report|null>(null),[copy,duplicate]=useState(false);
    const [archived,archive]=useState(false),[query,search]=useState("");
    const visible=rows.filter(r=>!!r.archived===archived&&(r.codes||[r.code]).some(c=>c.includes(query.trim().toUpperCase())));
    function begin(row:Report|null=null,clone=false){
        pick(row);duplicate(clone);choose(row?.kind??"Percent");scope(row?.target??"All");
        form(true);warn("");tell("");box.current?.scrollTo({top:0});
    }
    function lifecycle(r:Report){
        const op=r.archived?"restore":"archive";
        if(window.confirm(r.archived?"Restore "+r.code+" as paused?":"Archive "+r.code+"? It will disappear from billing. Past orders and usage stay intact."))
            void run({op,code:r.code});
    }
    const [period,show]=useState("");
    async function run(action?:{op:string;[key:string]:unknown}){
        if(pending.current)return;
        pending.current=true;wait(true);warn("");tell("");
        try{
            const token=await getToken();
            if(action){
                const saved=await request(outletId,token,{...action,version});
                form(false);search("");archive(action.op==="archive");
                tell(saved.code+((action.op==="duplicate"||action.op==="restore")?" saved as paused. Select Enable when ready.":" saved."));
            }
            const data=await request(outletId,token,{op:"report",from,to});
            set(data.rows);rev(data.version);show(from+" – "+to);
            if(!menu)catalog(await loadMenu(outletId,getToken,AbortSignal.timeout(20000)));
        }catch(e){warn(e instanceof Error?e.message:"Refresh offers.");}
        finally{pending.current=false;wait(false);box.current?.scrollTo({top:0});}
    }
    function create(f:FormData){
        const read=(k:string)=>String(f.get(k)??"");
        const amount=(k:string)=>Math.round(Number(read(k))*100);
        void run({op:copy?"duplicate":source?"edit":"create",code:source?.code,rule:{code:read("code"),kind,target,item:read("item"),second:read("second"),value:amount("value"),
            cap:amount("cap"),minimum:amount("minimum"),first:f.has("first"),limit:Number(read("limit")),perCustomer:Number(read("personal")),
            start:read("start"),end:read("end"),from:read("from"),until:read("until"),days:f.getAll("day").map(Number)}});
    }
    const products=menu?.products.map(x=><option key={x.productId} value={x.productId}>{x.name}</option>);
    return <>
        <button type="button" onClick={()=>{form(false);archive(false);search("");box.current?.showModal();void run();}}>Offers &amp; coupons</button>
        <dialog className={s.box} ref={box} aria-label="Offers and coupons" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.line}><div><h2>Offers &amp; coupons</h2><small>{outletName} · Owner · IST</small></div>
                <button disabled={busy} onClick={()=>box.current?.close()}>Close</button></div>
            {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
            <fieldset disabled={busy}>
                <div className={s.actions}><button aria-pressed={!adding} onClick={()=>{form(false);void run();}}>Performance</button>
                    <button disabled={!menu||version<0} aria-pressed={adding} onClick={()=>begin()}>+ New offer</button>
                    {busy&&<small>Checking…</small>}</div>
                {adding?<form key={(source?.code||"new")+(copy?"-copy":"")} onSubmit={e=>{e.preventDefault();create(new FormData(e.currentTarget));}}>
                    <b>{copy?"Duplicate "+source?.code:source?"Edit "+source.code:"Create a coupon"}</b>
                    {source&&<p>{copy?"Enter a new code. The copy starts paused with zero uses.":"Saved bills keep their original terms. Renaming preserves usage and reserves previous codes."}</p>}
                    <div className={s.fields}>
                        <label>Coupon code<input defaultValue={copy?"":source?.code} name="code" required placeholder="PIZZA20" maxLength={24}/></label>
                        <label>Offer<select value={kind} onChange={e=>{choose(e.target.value);if(e.target.value==="Combo")scope("Product");}}>
                            <option value="Percent">Percentage off</option><option value="Fixed">Fixed amount off</option>
                            <option value="BOGO">Buy one get one</option><option value="Combo">Two-product combo</option></select></label>
                        {kind!=="BOGO"&&<label>{kind==="Percent"?"Discount (%)":kind==="Combo"?"Combo price (₹)":"Discount (₹)"}<input name="value" key={kind} defaultValue={source&&source.kind===kind?source.value/100:""} type="number" step="0.01" min="0.01" max={kind==="Percent"?100:1000000} required/></label>}
                        {kind==="Percent"&&<label>Maximum saving (₹)<input name="cap" defaultValue={source?source.cap/100:""} type="number" step="0.01" min="0" placeholder="Unlimited"/></label>}
                        <label>Applies to<select disabled={kind==="Combo"} value={target} onChange={e=>scope(e.target.value)}><option>All</option><option>Category</option><option>Product</option></select></label>
                        {target!=="All"&&<label>{target}<select name="item" key={target} defaultValue={source?.target===target?source?.item:""} required><option value="">Choose…</option>{target==="Product"?products:menu?.categories.map(x=><option key={x.categoryId} value={x.categoryId}>{x.name}</option>)}</select></label>}
                        {kind==="Combo"&&<label>Second product<select required name="second" defaultValue={source?.second}><option value="">Choose…</option>{products}</select></label>}
                        <label>Minimum subtotal (₹)<input name="minimum" defaultValue={source?source.minimum/100:0} type="number" step="0.01" min="0"/></label>
                        <label>Total uses<input name="limit" defaultValue={source?.limit} type="number" min="0" placeholder="Unlimited"/></label>
                        <label>Uses per customer<input name="personal" defaultValue={source?.perCustomer} type="number" min="0" placeholder="Unlimited"/></label>
                    </div>
                    <label className="flex"><input style={{display:"inline",width:"auto"}} type="checkbox" name="first" defaultChecked={source?.first}/> First order only for a linked customer</label>
                    <div className={s.fields}>
                        <label>Start date<input type="date" name="start" defaultValue={source?.start}/></label><label>End date (inclusive)<input type="date" name="end" defaultValue={source?.end}/></label>
                        <label>Start time<input type="time" name="from" defaultValue={source?.from}/></label><label>End time (exclusive)<input type="time" name="until" defaultValue={source?.until}/></label>
                    </div>
                    <div className={s.actions}>{weekdays.map((day,i)=><label key={day}><input type="checkbox" name="day" value={i} defaultChecked={source?source.days.includes(i):true}/>{day}</label>)}</div>
                    <p>Blank dates or times leave those limits open. Zero uses means unlimited. Unpaid orders reserve uses until cancelled.</p>
                    <p>One code per bill. BOGO discounts the cheapest base items, one per pair. Combos cover one cheapest pair. Both exclude add-ons. The business discount limit still applies.</p>
                    <small>Active edits apply to new orders immediately. Paused codes remain paused.</small>
                    <div className={s.actions}><button className={s.save} type="submit">{copy?"Save duplicate":source?"Save changes":"Create offer"}</button><button type="button" onClick={()=>form(false)}>Cancel</button></div>
                </form>:<>
                    <div className={s.actions}><label>From<input type="date" value={from} onChange={e=>start(e.target.value)}/></label>
                        <label>Through<input type="date" value={to} onChange={e=>end(e.target.value)}/></label><button onClick={()=>void run()}>Run report</button></div>
                    <small>{period} · Paid, non-cancelled orders by payment date. Net food sales exclude tax and delivery. Gross profit subtracts saved food costs. A dash indicates no sales or incomplete costs.</small>
                    <div className={s.actions}>
                        <button aria-pressed={!archived} onClick={()=>archive(false)}>Current ({rows.filter(p=>!p.archived).length})</button>
                        <button aria-pressed={archived} onClick={()=>archive(true)}>Archived ({rows.filter(p=>p.archived).length})</button>
                        <input aria-label="Search coupons" type="search" placeholder="Current or previous code" value={query} onChange={e=>search(e.target.value)}/>
                    </div>
                    {!visible.length&&!busy&&<p>No matching coupons.</p>}
                    {visible.map(p=><section key={p.code+"-"+version} className={s.card}>
                        <div className={s.line}><strong>{p.code} · {p.archived?"Archived":p.active?"Active":p.enabled?"Outside schedule":"Paused"}</strong>
                            {!p.archived&&<button onClick={()=>void run({op:"toggle",code:p.code,enabled:!p.enabled})}>{p.enabled?"Pause":"Enable"}</button>}</div>
                        <b>{describe(p,menu)}</b>
                        <small>{p.start||"Any date"} – {p.end||"No expiry"} · {p.from?p.from+" – "+p.until:"All day"} · {p.days.map(d=>weekdays[d]).join(", ")}</small>
                        <small>Min {money(p.minimum)} · Cap {p.cap?money(p.cap):"—"} · Total limit {p.limit||"∞"} · Per customer {p.perCustomer||"∞"} {p.first?"· First order only":""}</small>
                        <div className={s.grid}><div><small>{p.orders} paid · Net sales</small><strong>{money(p.net)}</strong></div>
                            <div><small>Discounts</small><strong>{money(p.savings)}</strong></div><div><small>Gross profit</small><strong>{p.gross===null?"—":money(p.gross)}</strong></div></div>
                        {p.codes&&p.codes.length>1&&<small>Previous codes · {p.codes.filter(c=>c!==p.code).join(", ")}</small>}
                        <div className={s.actions}>
                            {!p.archived&&<button disabled={!menu} onClick={()=>begin(p)}>Edit</button>}
                            <button disabled={!menu} onClick={()=>begin(p,true)}>Duplicate</button>
                            <button onClick={()=>lifecycle(p)}>{p.archived?"Restore":"Archive"}</button>
                        </div>
                        <History outletId={outletId} code={p.code} menu={menu}/>
                    </section>)}
                </>}
            </fieldset>
        </dialog>
    </>;
}
