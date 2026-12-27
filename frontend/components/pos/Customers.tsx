"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import {amount,type Policy} from "../dashboard/LoyaltySettings";
import {money} from "./menu";
import s from "./PosContent.module.css";

type Person={id:string;phone:string;name:string;birthday:string;birthdayOffer:boolean;spent:number;visits:number;points:number;repeat:boolean;
    history:{id:string;at:string;status:string;payment:string;amount:number;items:string;reward?:string}[]};
export type Member={version:number;policy:Policy;discount:number;id:string;name:string;phone:string;reward:"none"|"birthday"|"points"};
function download(rows:Person[]){
    const csv=[["Name","Phone","Birthday MM-DD","Paid visits","Paid INR","Points","Birthday offer today"],...rows.map(c=>
        [c.name,c.phone,c.birthday,c.visits,(c.spent/100).toFixed(2),c.points,c.birthdayOffer?"Yes":"No"])]
        .map(row=>row.map(x=>'"'+String(x).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="customers.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function Customers({outletId,owner,member,choose,canReward}:{outletId:string;owner:boolean;member:Member|null;choose:(m:Member|null)=>void;canReward:(value:number,minimum:number)=>boolean}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null);
    const [settings,setSettings]=useState<{version:number;policy:Policy}|null>(null);
    const policy=settings?.policy;
    const [phone,setPhone]=useState(""),[name,setName]=useState(""),[birthday,setBirthday]=useState("");
    const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
    const [person,setPerson]=useState<Person|null>(null),[create,setCreate]=useState(false);
    const [report,setReport]=useState<Person[]|null>(null);
    function reset(){
        setCreate(false);setConsent(false);setName("");setBirthday("");setPerson(null);setError("");setReport(null);
    }
    async function run(op:string,number=phone){
        if(busy)return;
        setBusy(true);setError("");setReport(null);setPerson(null);
        try{
            const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,""),token=await getToken();
            if(!base||!token)throw Error("Please sign in again.");
            const r=await fetch(base+"/api/outlets/"+outletId+"/pos/customers",{method:"POST",cache:"no-store",
                headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
                body:JSON.stringify(op==="create"?{op,phone:number,name,birthday,consent}:op==="report"?{op}:{op,phone:number})});
            const result=await r.json();
            if(!r.ok||result.outletId!==outletId||!Array.isArray(result.data))throw Error(result.message||"Check customer details.");
            if(!result.settings?.policy)throw Error("Check server version.");
            setSettings(result.settings);
            if(op==="report"){setCreate(false);setReport(result.data);}
            else{setPerson(result.data[0]??null);setCreate(!result.data.length);}
        }catch(e){setError(e instanceof Error?e.message:"Search again.");}finally{setBusy(false);}
    }
    function attach(reward:Member["reward"]){
        if(!person||!settings)return;
        choose({...settings,discount:reward==="none"?0:amount(settings.policy,reward),id:person.id,name:person.name,phone:person.phone,reward});dialog.current?.close();
    }
    return <div className="my-3 grid gap-2">
        <button type="button" className={s.launch} onClick={()=>{
            reset();setPhone(member?.phone??"");dialog.current?.showModal();if(member)void run("find",member.phone);
        }}>Customers &amp; loyalty</button>
        {member&&<div className="rounded-xl bg-green-50 p-3 text-sm">
            <b>{member.name} · ••••{member.phone.slice(-4)}</b>
            <p>{member.reward==="none"?(member.policy.enabled?"Earning points":"Profile linked"):(member.reward==="points"?member.policy.cost+" points":"Birthday")+" · "+money(member.discount)+" off"}</p>
            <button className="underline" onClick={()=>choose(null)}>Detach customer</button> to use holds.
        </div>}
        <dialog ref={dialog} className="m-auto w-[94vw] max-w-2xl rounded-2xl bg-[#fff8ee] p-5 backdrop:bg-black/50" style={{maxHeight:"85dvh",overflowY:"auto"}}
            onCancel={e=>{if(busy)e.preventDefault();}} aria-label="Customers and loyalty">
            <div className={s.row}><h2 className="font-anton text-2xl">Customers &amp; loyalty</h2>
                <button disabled={busy} className={s.launch} onClick={()=>dialog.current?.close()}>Close</button></div>
            <p className="my-3 text-sm">Optional · This outlet only. Search by phone to see current offers.</p>
            <div className="flex flex-wrap items-center gap-2">
                <input className="min-w-0 flex-1 rounded-lg border bg-white p-3" type="tel" aria-label="Mobile number" placeholder="Mobile number" value={phone} disabled={busy}
                    onChange={e=>{reset();setPhone(e.target.value);}} onKeyDown={e=>{if(e.key==="Enter")void run("find");}}/>
                <button className={s.launch} disabled={busy} onClick={()=>run("find")}>Search</button>
                {owner&&<button className={s.launch} disabled={busy} onClick={()=>run("report")}>Customer report</button>}
            </div>
            {busy&&<p role="status">Loading…</p>}
            {error&&<p className="text-red-700" role="alert">{error}</p>}
            {create&&<div className="mt-4 grid gap-3">
                <b>New customer</b>
                <label>Name<input className="block w-full rounded-lg border bg-white p-2" maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
                <label>Birthday · optional, MM-DD<input className="block w-full rounded-lg border bg-white p-2" maxLength={5} placeholder="12-27" value={birthday} onChange={e=>setBirthday(e.target.value)}/></label>
                <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Customer agrees to save these details and order history for rewards.</label>
                <button className={s.primary} disabled={busy||!consent||!name.trim()} onClick={()=>run("create")}>Save profile</button>
            </div>}
            {person&&<div className="mt-4 grid gap-3">
                <div className="rounded-xl bg-white p-4"><strong>{person.name} · {person.phone}</strong>
                <p>{person.repeat?"Repeat customer · ":""}{person.visits} paid visits · {money(person.spent)} spent · {person.points} points</p>
                {person.birthday&&<p>Birthday · {person.birthday} (MM-DD)</p>}</div>
                <button className={s.primary} onClick={()=>attach("none")}>Use customer without reward</button>
                {policy&&<>
                    <p>{policy.enabled?"Earn "+policy.earn+" points per full "+money(policy.spend)+" of paid food, excluding tax and delivery. "+(policy.days?"New points expire after "+policy.days+" days.":"New points never expire."):"Points are off."}</p>
                    <p>A reward replaces a manual discount. Minimum subtotal {money(policy.minimum)}. The bill must exceed the reward and meet the billing discount limit.</p>
                    {policy.enabled&&<button className={s.launch} disabled={person.points<policy.cost||!canReward(amount(policy,"points"),policy.minimum)} onClick={()=>attach("points")}>Redeem {policy.cost} points · {money(amount(policy,"points"))} off</button>}
                    {person.birthdayOffer&&<button className={s.launch} disabled={!canReward(amount(policy,"birthday"),policy.minimum)} onClick={()=>attach("birthday")}>Birthday · {money(amount(policy,"birthday"))} off</button>}
                </>}
                <b>Order history ({person.history.length})</b>
                {person.history.map(o=><article key={o.id} className="rounded-lg bg-white p-3 text-sm">
                    <strong>#{o.id.slice(0,8).toUpperCase()} · {money(o.amount)} · {o.status} · {o.payment}</strong>
                    <p>{new Date(o.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>
                    <p>{o.items}</p>{o.reward&&o.reward!=="none"&&<p>Offer · {o.reward}</p>}</article>)}
            </div>}
            {report&&<div className="mt-4 grid gap-2"><strong>{report.length} customers · {report.filter(c=>c.repeat).length} repeat</strong>
                <button className={s.launch} onClick={()=>download(report)}>Download CSV</button>
                {report.map(c=><button key={c.id} className="rounded-lg bg-white p-3 text-left" onClick={()=>{setPhone(c.phone);void run("find",c.phone);}}>
                    <b>{c.name} · {c.phone}</b><br/>{c.visits} visits · {money(c.spent)} · {c.points} points {c.birthdayOffer?"· Birthday today":""}</button>)}
            </div>}
        </dialog>
    </div>;
}
