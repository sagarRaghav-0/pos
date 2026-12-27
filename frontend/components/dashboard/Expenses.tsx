"use client";
import {useRef,useState,type FormEvent} from "react";
import {staffApi} from "../../lib/staffApi";
import {useAuth} from "@clerk/nextjs";
import {estimate,blockers,knownBalance,csvCell,type Food,type Costs} from "./expenseSummary";
import s from "./Expenses.module.css";

type Item={id:string,date:string,note:string,amount:number,category:string,source:string,series?:string,voidReason?:string,status:string};
type Sheet=Costs&{month:string,asOf:string,end:string,outletId:string,revision:number,categories:string[],exclusions:string[],
    items:Item[],groups:[string,number][],upcoming:number};
const cash=(v:number|null|undefined)=>v==null?"—":(v/100).toLocaleString("en-IN",{style:"currency",currency:"INR"});
function download(data:Sheet,outlet:string){
    const rows=[["Outlet","Date (IST)","Category","Description","Source","Amount INR","Status","Void reason","Reference","Series"],
        ...data.items.map(i=>[outlet,i.date,i.category,i.note,i.source,(i.amount/100).toFixed(2),i.status,i.voidReason||"",i.id,i.series||""])];
    const csv=rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="expenses-"+data.month+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export default function Expenses({outletId,outletName}:{outletId:string,outletName:string}){
    const modal=useRef<HTMLDialogElement>(null);
    const {getToken}=useAuth();
    const [data,setData]=useState<Sheet>();
    const [food,setFood]=useState<Food>();
    const [error,warn]=useState("");
    const [busy,wait]=useState(false);
    const [tab,show]=useState("Overview");
    const [search,filter]=useState("");
    const [months,repeat]=useState(1);
    const [message,notify]=useState("");
    const base="outlets/"+outletId+"/pos/";
    async function load(month="",body?:Record<string,unknown>){
        if(busy)return;
        wait(true);warn("");notify("");
        try{
            const token=await getToken();
            if(body){
                await staffApi(token,base+"expenses","POST",{...body,month,revision:data?.revision});
                notify("Saved. The register balance was not changed.");
                show("Entries");filter("");repeat(1);
            }
            const result=await staffApi<Sheet>(token,base+"expenses"+(month?"?month="+encodeURIComponent(month):""));
            if(result.outletId!==outletId||month&&month!==result.month)throw Error("Outlet or month changed. Reopen the report.");
            setData(result);setFood(undefined);
            const from=result.month+"-01",to=result.asOf<result.end?result.asOf:result.end;
            if(from<=to)try{
                const f=await staffApi<Food>(token,base+"food-cost?from="+from+"&to="+to);
                if(f.outletId===outletId&&f.from===from&&f.to===to)setFood(f);
            }catch{warn("Food cost report unavailable. Expenses are still accessible.")}
        }catch(e){
            warn((e instanceof Error?e.message:"Could not verify save.")+" Refresh before retrying.");
            if(!body)setData(undefined);
        }finally{wait(false)}
    }
    function submit(e:FormEvent<HTMLFormElement>,action:string,item?:Item){
        e.preventDefault();
        if(!data)return;
        const values=Object.fromEntries(new FormData(e.currentTarget));
        if(action==="classify"&&values.custom)values.category=values.custom;
        if(action==="classify"&&!values.category){warn("Select a category first.");return}
        const confirmText=action==="add"?"Record "+cash(Math.round(Number(values.amount)*100))+" for "+values.category+" at "+outletName+" starting "+values.date+" for "+months+" month(s)?":action==="void"?"Void this single entry? Other months will remain unchanged.":"Classify this withdrawal as "+values.category+"? The drawer balance stays unchanged.";
        if(window.confirm(confirmText))void load(data.month,{...values,action,id:item?.id,months});
    }
    const net=data?estimate(data,food):null;
    const issues=data?blockers(data,food):[];
    const balance=data?knownBalance(data,food):null;
    const canAdd=data&&data.month<=data.asOf.slice(0,7);
    const rows=data?.items.filter(i=>[i.note,i.category,i.source,i.status,i.date].join(" ").toLowerCase().includes(search.toLowerCase().trim()))||[];
    return <>
        <button type="button" onClick={()=>{modal.current?.showModal();show("Overview");filter("");repeat(1);void load()}}>Expenses & profit</button>
        <dialog ref={modal} className={s.box} aria-label="Expenses and operating profit" onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{setData(undefined);setFood(undefined)}}>
            <div className={s.line}><div><h2>Expenses & profit</h2><small>{outletName} · IST · Owner</small></div>
                <button disabled={busy} onClick={()=>modal.current?.close()}>Close</button></div>
            {error&&<p role="alert">{error}</p>}
            {message&&<p role="status">{message}</p>}
            {busy&&<p>Updating report…</p>}
            <fieldset disabled={busy}>
                <div className={s.actions}>
                    {data&&<label>Report month<input type="month" value={data.month} onChange={e=>{if(e.target.value){show("Overview");filter("");repeat(1);void load(e.target.value)}}}/></label>}
                    <button onClick={()=>load(data?.month)}>Refresh</button>
                    {data&&<button onClick={()=>download(data,outletName)}>Expenses CSV</button>}
                </div>
                {data&&<>
                    <nav className={s.actions}>
                        {["Overview","Entries","New expense"].map(t=><button key={t} aria-pressed={t===tab} disabled={t==="New expense"&&!canAdd} onClick={()=>{show(t);filter("");notify("");repeat(1)}}>{t}{t==="Entries"?" ("+data.items.length+")":""}</button>)}
                    </nav>
                    {data.pending>0&&<button className={s.review} onClick={()=>{show("Entries");filter("Review")}}>Review {data.pending} drawer expense(s) →</button>}
                    {tab==="Overview"?<>
                        <div className={s.grid}>
                            <div><small>Operating profit estimate</small><strong>{cash(net)}</strong></div>
                            <div><small>Operating expenses</small><strong>{cash(data.total)}</strong></div>
                            <div><small>Earned salaries</small><strong>{cash(data.payroll.cost)}</strong></div>
                        </div>
                        {!canAdd?<p>Future month. Scheduled entries are excluded until their due date.</p>:<>
                            <p>Paid food sales through {food?.to||"the selected period"} less ingredient costs, waste, prepared cancellations, expenses and full-month payroll. This estimate excludes delivery revenue and tax.</p>
                            <div className={s.card}>
                                <div className={s.line}><b>Net food sales</b><b>{cash(food?.paid.net)}</b></div>
                                <div className={s.line}><span>Ingredients for paid orders</span>{cash(food?.paid.known)}</div>
                                <div className={s.line}><span>Waste</span>{cash(food?.waste.known)}</div>
                                <div className={s.line}><span>Prepared cancellations</span>{cash(food?.prepared.known)}</div>
                                <div className={s.line}><span>Salaries including approved overtime</span>{cash(data.payroll.cost)}</div>
                                {data.groups.map(([name,value])=><div className={s.line} key={name}><span>{name}</span>{cash(value)}</div>)}
                                <div className={s.line}><b>Operating profit estimate</b><b>{cash(net)}</b></div>
                            </div>
                            {net===null&&!busy&&<section className={s.card}>
                                <b>Why profit is unavailable</b>
                                {issues.length?issues.map(reason=><p role="alert" key={reason}>{reason}</p>):<p role="alert">A saved total is invalid. Check the source reports.</p>}
                                {food?.details?.slice(0,30).map((detail,i)=><p key={i}>{detail}</p>)}
                                {food?.details?.length===30&&<small>Showing the first 30 affected tickets.</small>}
                                {balance!==null&&<><div className={s.line}><b>Sales less known costs</b><b>{cash(balance)}</b></div>
                                <small>Missing costs are excluded. This subtotal can overstate profit.</small></>}
                            </section>}
                            <p>Payroll · {data.payroll.count} salaries included · {data.payroll.drafts} draft · {data.payroll.missing} missing. Drafts include unmarked days. Advance recoveries and deductions do not reduce earned salary expense.</p>
                            {!data.payroll.count&&<p>No configured salaries included for this outlet and month.</p>}
                        </>}
                        <p>Scheduled later this month · {cash(data.upcoming)}</p>
                        <p>Use POS / Billing → Cash register → Expense for drawer cash. Classify it here once. Purchases and payroll settlements have separate records.</p>
                    </>:tab==="New expense"?<>
                        <p>Use this for operating costs outside the drawer. Record stock through Purchases and salaries through Attendance & payroll.</p>
                        <form className={s.card} onSubmit={e=>submit(e,"add")}>
                            <div className={s.fields}>
                                <label>Date<input type="date" name="date" required min={data.month+"-01"} max={data.end<data.asOf?data.end:data.asOf} defaultValue={data.end<data.asOf?data.end:data.asOf}/></label>
                                <label>Amount (₹)<input type="number" min="0.01" step="0.01" max="9999999.99" name="amount" required/></label>
                                <label>Category · select or type<input name="category" list="expense-tags" maxLength={40} required placeholder="e.g. Rent"/></label>
                                <label>Source<select name="source">{["Bank / UPI","Card","Outside cash","Accrued"].map(k=><option key={k}>{k}</option>)}</select></label>
                            </div>
                            <label>Description or invoice reference<input name="note" required minLength={2} maxLength={120} placeholder="e.g. Shop lease, unit 12"/></label>
                            <label>Frequency<select value={months} onChange={e=>repeat(Number(e.target.value))}>
                                {Array.from({length:24},(_,n)=><option key={n} value={n+1}>{n===0?"Once":"Monthly for "+(n+1)+" months"}</option>)}
                            </select></label>
                            {months>1&&<p>Includes the first month. Later entries accrue on the same day or the last day of shorter months. This records a cost, without making payments.</p>}
                            <button className={s.save}>Review expense</button>
                        </form>
                    </>:<>
                        <input type="search" aria-label="Search expenses" value={search} placeholder="Search date, reference, category or status" onChange={e=>filter(e.target.value)}/>
                        {!rows.length&&<p>No matching expenses.</p>}
                        {rows.map(i=><section className={s.card} key={i.id}>
                            <div className={s.line}><b>{i.note}</b><b>{cash(i.amount)}</b></div>
                            <small>{i.date} · {i.category} · {i.source} · {i.status}{i.series?" · Recurring":""}</small>
                            {i.voidReason&&<p>Voided · {i.voidReason}</p>}
                            {i.source==="Drawer"?<form key={data.revision} className={s.actions} onSubmit={e=>submit(e,"classify",i)}>
                                <label>Drawer classification<select name="category" key={i.category} defaultValue={i.status==="Review"?"":i.category}>
                                    <option value="">Choose category</option>
                                    <optgroup label="Include in operating costs">{data.categories.map(c=><option key={c}>{c}</option>)}</optgroup>
                                    <optgroup label="Exclude from operating costs">{data.exclusions.map(c=><option key={c}>{c}</option>)}</optgroup>
                                </select></label><label>Or new category<input maxLength={40} name="custom" placeholder="Optional override"/></label><button>Save classification</button>
                            </form>:!i.voidReason&&<details><summary>Void this entry</summary>
                                <form className={s.actions} onSubmit={e=>submit(e,"void",i)}><input name="reason" placeholder="Reason for correction" required minLength={2} maxLength={120}/><button>Void entry</button></form>
                            </details>}
                        </section>)}
                    </>}
                    <datalist id="expense-tags">{data.categories.map(k=><option key={k} value={k}/>)}</datalist>
                </>}
            </fieldset>
        </dialog>
    </>
}
