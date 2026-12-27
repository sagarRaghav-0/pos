"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState,type FormEvent} from "react";
import {staffApi} from "../../lib/staffApi";
import s from "./Attendance.module.css";

type Day={kind:string,start?:string,end?:string,ot:number,reason?:string};
type Pay={salary:number,rate:number,advance:number,deduction:number,note:string,loss:number,extra:number,net:number};
type Row={id:string,name:string,active:boolean,revision:number,openDay?:string,days:Record<string,Day>,
    summary:{count:number,unmarked:number,worked:number,ot:number,present:number,leave:number,unpaid:number,open:boolean},
    pay?:Pay|null,closed?:{at:string,name:string}};
type Sheet={owner:boolean,lead:boolean,date:string,month:string,rows:Row[]};
type Props={outletId:string,outletName:string,compact?:boolean};
const rupees=(v:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(v/100);
const hours=(m:number)=>Math.floor(m/60)+"h "+m%60+"m";
const clock=(v?:string)=>v?new Date(v).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"}):"";
function crossesMidnight(d?:Day){
    return !!(d?.start&&d.end&&new Date(Date.parse(d.start)+19800000).toISOString().slice(0,10)!==new Date(Date.parse(d.end)+19800000).toISOString().slice(0,10));
}
function span(d?:Day){
    if(!d)return "Unmarked";
    if(!d.start)return d.kind;
    return clock(d.start)+" – "+(d.end?clock(d.end)+(crossesMidnight(d)?" (+1)":""):"Working");
}
function slip(row:Row,month:string,outlet:string){
    const p=row.pay!;
    return [
        [outlet,month],[row.closed?"Salary slip":"Draft salary estimate",row.closed?.name||row.name],
        ["Employee reference",row.id.slice(-8)],["Days worked",String(row.summary.present)],["Hours worked",hours(row.summary.worked)],
        ["Base salary",rupees(p.salary)],["Unpaid days ("+row.summary.unpaid+")",rupees(-p.loss)],
        ["Approved overtime ("+hours(row.summary.ot)+")",rupees(p.extra)],["Advance recovery",rupees(-p.advance)],
        ["Other deductions",rupees(-p.deduction)],["Net amount due",rupees(p.net)],["Notes",p.note||"—"]
    ];
}
function printSlip(lines:string[][]){
    const win=window.open("","_blank","width=650,height=780");
    if(!win){window.alert("Allow pop-ups to print a salary slip.");return}
    win.opener=null;
    const doc=win.document;
    doc.title="Salary slip";
    const css=doc.createElement("style");
    css.textContent="body{font:16px Arial;color:#252525;margin:10%}p{display:flex;justify-content:space-between;gap:2em;border-bottom:1px solid #ddd;padding:12px 0;overflow-wrap:anywhere}b{text-align:right}p:nth-child(2),p:nth-last-child(2){font-size:20px;font-weight:bold}";
    doc.head.append(css);
    for(const [label,value] of lines){
        const p=doc.createElement("p"),b=doc.createElement("b");
        b.textContent=value;p.append(label,b);doc.body.append(p);
    }
    doc.body.append("For review and records. This slip does not confirm payment.");
    win.focus();win.print();
}
function download(sheet:Sheet,outlet:string){
    const rows=[["Outlet","Employee","ID","Date IST","Status","Start IST","End IST","Next day","Approved OT minutes"]];
    for(const r of sheet.rows)for(let i=1;i<=r.summary.count;i++){
        const date=sheet.month+"-"+String(i).padStart(2,"0"),d=r.days[date];
        rows.push([outlet,r.name,r.id,date,d?.kind||"Unmarked",clock(d?.start),clock(d?.end),
            crossesMidnight(d)?"Yes":"",String(d?.ot??0)]);
    }
    const csv=rows.map(line=>line.map(v=>'"'+(/^\s*[=+\-@]/.test(v)?"'":"")+v.replaceAll('"','""')+'"').join(",")).join("\r\n");
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    link.download="attendance-"+sheet.month+".csv";link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}
export default function Attendance(props:Props){
    const {userId}=useAuth();
    return <Panel key={JSON.stringify([props.outletId,userId])} {...props}/>;
}
function Panel({outletId,outletName,compact}:Props){
    const dialog=useRef<HTMLDialogElement>(null);
    const {getToken}=useAuth();
    const [sheet,setSheet]=useState<Sheet>();
    const [selected,select]=useState("");
    const [date,pick]=useState("");
    const [error,warn]=useState("");
    const [generation,refreshForm]=useState(0);
    const [dirty,markDirty]=useState(false);
    const [busy,wait]=useState(false);
    const [tab,choose]=useState<"Attendance"|"Payroll">("Attendance");
    const [status,setStatus]=useState("Work");
    const path="outlets/"+outletId+"/pos/payroll";
    const row=sheet?.rows.find(p=>p.id===selected);
    const day=row?.days[date];
    async function request(month="",change?:Record<string,unknown>,reset=false){
        if(busy)return;
        wait(true);warn("");
        try{
            if(change)await staffApi(await getToken(),path,"POST",change);
            const result=await staffApi<Sheet>(await getToken(),path+(month?"?month="+encodeURIComponent(month):""));
            setSheet(result);markDirty(false);refreshForm(generation+1);
            if(reset||!date.startsWith(result.month))pick(result.date.startsWith(result.month)?result.date:result.month+"-01");
            if(reset){select(result.lead?"":result.rows[0]?.id||"");choose("Attendance")}
            setStatus("Work");
        }catch(e){warn((e instanceof Error?e.message:"Connection failed.")+" Refresh to check saved data.");setSheet(undefined)}
        finally{wait(false)}
    }
    function update(r:Row,action:string,fields:Record<string,unknown>={}){
        if(!sheet)return;
        const d=action==="out"?r.openDay:action==="in"?sheet.date:date;
        if(!d)return;
        void request(sheet.month,{...fields,id:r.id,revision:r.revision,month:d.slice(0,7),date:d,action});
    }
    function submit(e:FormEvent<HTMLFormElement>,r:Row,action:string){
        e.preventDefault();
        const fields=Object.fromEntries(new FormData(e.currentTarget));
        if(action==="correct"&&!window.confirm("Replace attendance for "+r.name+" on "+date+"? This clears any overtime for that day."))return;
        if(action==="settings"&&!window.confirm("Save the entered totals for "+r.name+" for "+sheet?.month+"? These replace this month's previous amounts."))return;
        update(r,action,action==="overtime"?{ot:Number(fields.ot)}:fields);
    }
    function punch(r:Row){
        if(!sheet)return null;
        if(r.openDay)return <button onClick={()=>update(r,"out")}>Check out · {r.openDay}</button>;
        if(date===sheet.date&&r.active&&!r.days[date])return <button className={s.red} onClick={()=>update(r,"in")}>Check in</button>;
        return null;
    }
    return <>
        <button className={s.launch} onClick={()=>{dialog.current?.showModal();void request("",undefined,true)}}>{compact?"Clock":"Attendance & payroll"}</button>
        <dialog className={s.box} aria-label="Attendance" ref={dialog} onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{setSheet(undefined);warn("")}}>
            <div className={s.line}><div><h2>{sheet?.owner?"Attendance & payroll":"Attendance"}</h2><small>{outletName} · IST</small></div>
            <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            {error&&<p role="alert">{error}</p>}
            {busy&&<p role="status">Please wait…</p>}
            <fieldset disabled={busy}>
            <div className={s.line}>
                {sheet&&<label>Month<input type="month" max={sheet.date.slice(0,7)} value={sheet.month} onChange={e=>{if(e.target.value)void request(e.target.value)}}/></label>}
                {sheet&&tab==="Attendance"&&<label>Day<input type="date" value={date} min={sheet.month+"-01"} max={sheet.date.startsWith(sheet.month)?sheet.date:sheet.month+"-"+String(new Date(Date.UTC(Number(sheet.month.slice(0,4)),Number(sheet.month.slice(5)),0)).getUTCDate())} onChange={e=>{if(e.target.value.startsWith(sheet.month)){pick(e.target.value);setStatus("Work")}}}/></label>}
                <button onClick={()=>request(sheet?.month,undefined,!sheet)}>Refresh</button>
                {sheet?.lead&&<button onClick={()=>download(sheet,outletName)}>Attendance CSV</button>}
            </div>
            {sheet&&<>
                {sheet.lead&&<div className={s.line}>
                    <button onClick={()=>{choose("Attendance");select("")}}>All employees</button>
                    {sheet.owner&&<button onClick={()=>{choose("Payroll");select("")}}>Monthly payroll</button>}
                </div>}
                {!sheet.rows.length&&<p>No employees assigned here. The owner can add staff in Dashboard → Employees.</p>}
                {tab==="Payroll"&&sheet.owner&&!row&&<div className={s.summary}>Net estimate · {rupees(sheet.rows.reduce((sum,r)=>sum+(r.pay?.net??0),0))} · {sheet.rows.filter(r=>r.pay).length} salaries set · {sheet.rows.filter(r=>r.closed).length} locked</div>}
                {!row&&sheet.rows.map(r=><div className={s.card} key={r.id}>
                    <div className={s.line}><div><b>{r.name}{!r.active?" · Inactive":""}</b><small>#{r.id.slice(-8)} · {r.summary.present} worked · {r.summary.leave} leave · {r.summary.unmarked} unmarked</small></div>
                    {tab==="Attendance"?<><b>{span(r.days[date])}</b>{punch(r)}</>:<b>{r.pay?(r.closed?"Locked ":"Draft ")+rupees(r.pay.net):"Set salary"}</b>}
                    <button onClick={()=>{markDirty(false);select(r.id);setStatus("Work")}}>Details →</button></div>
                </div>)}
                {row&&<section key={row.id+date+row.revision+tab+generation}>
                    <div className={s.line}><h3>{row.name} · {sheet.month}</h3>
                    {sheet.owner&&<button onClick={()=>{markDirty(false);choose(tab==="Attendance"?"Payroll":"Attendance")}}>{tab==="Attendance"?"Payroll":"Attendance"}</button>}</div>
                    <div className={s.summary}>{row.summary.present} worked · {hours(row.summary.worked)} · {hours(row.summary.ot)} overtime · {row.summary.leave} leave · {row.summary.unmarked} unmarked</div>
                    {tab==="Attendance"?<>
                        <div className={s.line}><b>{date} · {span(day)}</b>{punch(row)}</div>
                        {day?.reason&&<p>{day.reason}</p>}
                        {sheet.owner&&!row.closed&&date<=sheet.date&&<>
                        <details className={s.card}><summary>Record leave, absence or correct times</summary>
                            <form onSubmit={e=>submit(e,row,"correct")}>
                            <label>Status<select name="kind" value={status} onChange={e=>setStatus(e.target.value)}>
                                {["Work","Paid leave","Unpaid leave","Absent","Day off","Outside employment","Clear"].map(k=><option key={k}>{k}</option>)}
                            </select></label>
                            {status==="Work"&&<><label>Start<input name="start" type="time" required defaultValue={clock(day?.start)}/></label>
                            <label>End (earlier means next day)<input type="time" name="end" required defaultValue={clock(day?.end)}/></label></>}
                            <label>Reason visible to staff<input required name="reason" maxLength={160}/></label>
                            <button>Save attendance</button></form>
                        </details>
                        {day?.end&&<form className={s.card} onSubmit={e=>submit(e,row,"overtime")}><label>Approved overtime minutes<input name="ot" type="number" min={0} step={1} required defaultValue={day.ot}/></label><button>Save overtime</button></form>}
                        </>}
                        <h3>Daily records</h3>
                        {Object.entries(row.days).sort(([a],[b])=>b.localeCompare(a)).map(([key,d])=><div className={s.line} key={key}><button onClick={()=>{pick(key);setStatus("Work")}}>{key}</button><span>{span(d)}</span><small>{d.ot} min OT</small></div>)}
                    </>:sheet.owner&&<>
                        <p>Unpaid leave, absence and days outside employment reduce salary by calendar day. Unmarked days are included in this estimate. Overtime uses approved minutes.</p>
                        {!row.closed&&<form className={s.card} onChange={()=>markDirty(true)} onSubmit={e=>submit(e,row,"settings")}>
                            {(["salary","rate","advance","deduction"] as const).map((k,i)=><label key={k}>{["Monthly salary","Overtime per hour","Advance recovery this month","Other deductions"][i]} (₹)
                                <input type="number" name={k} min={k==="salary"?0.01:0} max="9999999.99" step="0.01" required defaultValue={((row.pay?.[k]??0)/100).toFixed(2)}/></label>)}
                            <label>Adjustment notes<input name="note" maxLength={160} defaultValue={row.pay?.note}/></label>
                            <button className={s.red}>Save monthly amounts</button>
                        </form>}
                        {row.pay&&<div className={s.card}>
                        {slip(row,sheet.month,outletName).map(([k,v])=><div key={k+"-"+v} className={s.line}><span>{k}</span><b>{v}</b></div>)}
                        {dirty&&<p role="alert">Save changes before printing or locking.</p>}<p>Uses saved amounts only. No transfer or automatic statutory calculations.</p>
                        <div className={s.line}><button disabled={dirty} onClick={()=>printSlip(slip(row,sheet.month,outletName))}>Print {row.closed?"salary slip":"draft"}</button>
                        {!row.closed&&<button disabled={dirty||sheet.month>=sheet.date.slice(0,7)||!!row.summary.unmarked||row.summary.open||row.pay.net<0} onClick={()=>{if(window.confirm("Permanently lock saved pay and attendance for "+row.name+" · "+sheet.month+" · "+rupees(row.pay!.net)+"? Unsaved edits are excluded."))update(row,"close")}}>Lock month</button>}</div>
                        {!row.closed&&<small>Lock after month-end with every day recorded, shifts closed and pay reviewed.</small>}
                        </div>}
                    </>}
                </section>}
            </>}
            </fieldset>
        </dialog>
    </>
}
