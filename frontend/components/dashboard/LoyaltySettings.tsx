"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import {money} from "../pos/menu";
import s from "./Expenses.module.css";

export type Policy={enabled:boolean;birthdays:boolean;spend:number;earn:number;cost:number;off:number;birthdayOff:number;minimum:number;cap:number;days:number};
type Row={version:number;policy:Policy;at:string;by:string};
type Data={history:Row[];defaults:Policy;outletId:string};
const labels={spend:"Spend per earning step (₹)",earn:"Points earned per step",cost:"Points to redeem",off:"Redemption discount (₹)",birthdayOff:"Birthday discount (₹)",minimum:"Minimum subtotal (₹)",cap:"Maximum reward per order (₹)",days:"Points expire after (days)"};
type Field=keyof typeof labels;
const keys=Object.keys(labels) as Field[];
const scale=(k:Field)=>["earn","cost","days"].includes(k)?1:100;
export function amount(p:Policy,kind:string){
    const n=kind==="points"?p.off:p.birthdayOff;
    return p.cap?Math.min(n,p.cap):n;
}
function summary(p:Policy){
    return [p.enabled?p.earn+" pts / "+money(p.spend)+" · "+p.cost+" pts for "+money(p.off):"Points off",
        p.birthdays?"Birthday "+money(p.birthdayOff):"Birthdays off","Min "+money(p.minimum),p.cap?"Cap "+money(p.cap):"No reward cap",
        p.days?p.days+" days":"No expiry"].join(" · ");
}
export default function LoyaltySettings({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null);
    const [data,setData]=useState<Data>();
    const [busy,setBusy]=useState(false),[message,tell]=useState(""),[sample,setSample]=useState("500");
    const [draft,setDraft]=useState<Policy>(),[values,setValues]=useState<Record<string,string>>({});
    function fill(p:Policy){
        setDraft(p);setValues(Object.fromEntries(keys.map(k=>[k,String(p[k]/scale(k))])));
    }
    const policy=draft?{...draft}:undefined;
    let valid=!!policy;
    if(policy)for(const k of keys){
        const text=values[k]??"",unit=scale(k),v=Math.round(Number(text)*unit);
        if(!(unit===1?/^\d+$/:/^\d+(?:\.\d{1,2})?$/).test(text)||!Number.isSafeInteger(v)||
            v<(["days","cap","minimum"].includes(k)?0:1)||v>(k==="days"?3650:unit===1?100000:100000000))valid=false;
        policy[k]=v;
    }
    const order=Math.round(Number(sample)*100);
    const version=data?.history[0]?.version??0;
    async function run(op:"load"|"save"){
        if(busy)return;
        if(op==="save"&&(!valid||!policy||!window.confirm("Apply to new orders at "+outletName+"?\n"+summary(policy))))return;
        setBusy(true);tell("");
        try{
            const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Check your sign-in.");
            const r=await fetch(base+"/api/outlets/"+outletId+"/pos/loyalty-settings",{method:"POST",cache:"no-store",
                headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
                body:JSON.stringify(op==="save"?{op,version,policy}:{op})});
            const body=await r.json();
            if(!r.ok||body.outletId!==outletId||!Array.isArray(body.history)||!body.defaults)throw Error(body.message||"Could not verify settings.");
            setData(body);fill(body.history[0]?.policy??body.defaults);
            if(op==="save")tell("Saved for new orders at "+outletName+".");
        }catch(e){tell(e instanceof Error?e.message:"Check the connection and reload.");}finally{setBusy(false);}
    }
    return <>
        <button type="button" onClick={()=>{setData(undefined);setDraft(undefined);dialog.current?.showModal();void run("load");}}>Loyalty settings</button>
        <dialog ref={dialog} className={s.box} aria-label="Loyalty settings" onCancel={e=>{if(busy)e.preventDefault();}}>
            <div className={s.line}><div><h2>Loyalty settings</h2><small>{outletName} · Owner only</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            <fieldset disabled={busy}>
                <div className={s.actions}><button onClick={()=>run("load")}>Reload</button>
                    {data&&<button onClick={()=>{fill(data.defaults);tell("Default values loaded. Save to apply.");}}>Use defaults</button>}
                    {busy&&<span>Working…</span>}</div>
                {data&&policy&&<>
                    <div className={s.fields}>
                        <label>Loyalty points<select value={String(policy.enabled)} onChange={e=>setDraft({...draft!,enabled:e.target.value==="true"})}><option value="true">On</option><option value="false">Off</option></select></label>
                        <label>Birthday offers<select value={String(policy.birthdays)} onChange={e=>setDraft({...draft!,birthdays:e.target.value==="true"})}><option value="true">On</option><option value="false">Off</option></select></label>
                        {keys.map(k=><label key={k}>{labels[k]}<input value={values[k]??""} inputMode={scale(k)===1?"numeric":"decimal"}
                            onChange={e=>{setValues({...values,[k]:e.target.value});tell("");}}/></label>)}
                    </div>
                    <p>Use 0 for no minimum, no reward cap or no expiry. The minimum and cap apply to both offers. The billing discount limit still applies.</p>
                    <p>Changes apply to new orders. Existing points retain their expiry. New points expire at midnight IST after the selected number of calendar days, counting payment day as day one.</p>
                    <div className={s.card}><strong>Live preview</strong>
                        <label>Example food subtotal (₹)<input type="number" min="0" step="0.01" value={sample} onChange={e=>setSample(e.target.value)}/></label>
                        {!valid?<p role="alert">Use positive amounts with up to 2 decimals, whole points (1–100,000) and expiry of 0–3,650 days.</p>:
                        !sample||!Number.isSafeInteger(order)||order<0||order>100000000?<p>Check the example subtotal.</p>:<>
                            <p>{policy.enabled?Math.floor(order/policy.spend)*policy.earn+" points before rewards":"Points off"} · Example excludes tax, delivery and manual discounts.</p>
                            {(["points","birthday"] as const).map(k=>{
                                const discount=amount(policy,k);
                                if(!(k==="points"?policy.enabled:policy.birthdays))return null;
                                return <p key={k}>{k==="points"?policy.cost+" points":"Birthday"} · {order>=policy.minimum&&order>discount?
                                    money(discount)+" off → "+money(order-discount):"Subtotal too low"}</p>;
                            })}
                        </>}
                    </div>
                    <button className={s.save} disabled={!valid} onClick={()=>run("save")}>Save settings</button>
                </>}
                {message&&<p role="status">{message}</p>}
                {data&&<details className={s.card}><summary>Change history ({data.history.length})</summary>
                    {data.history.map(row=><article key={row.version} className={s.card}><b>v{row.version} · {new Date(row.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</b>
                        <small>Saved by {row.by}</small><p>{summary(row.policy)}</p><button onClick={()=>{fill(row.policy);tell("Earlier values loaded. Save to apply.");dialog.current?.scrollTo({top:0});}}>Load these values</button></article>)}
                    <p>Original · {summary(data.defaults)}</p></details>}
            </fieldset>
        </dialog>
    </>;
}
