"use client";
import Offers from "./Offers";
import Deliveries from "./Deliveries";
import Feedback from "./Feedback";
import LoyaltySettings from "./LoyaltySettings";
import Backups from "./Backups";
import Expenses from "./Expenses";
import Attendance from "./Attendance";
import Employees from "./Employees";
import CancellationLog from "./CancellationLog";
import StockAudits from "./StockAudits";
import StockTransfers from "./StockTransfers";
import InventoryReports from "./InventoryReports";
import FoodCost from "./FoodCost";
import StockAlerts from "./StockAlerts";
import AddonMappings from "../inventory/AddonMappings";
import Recipes from "../inventory/Recipes";
import Purchases from "../inventory/Purchases";
import OutletStock from "../inventory/OutletStock";
import Ingredients from "../inventory/Ingredients";
import SalesReports from "./SalesReports";
import {useAuth} from "@clerk/nextjs";
import {useEffect,useRef,useState} from "react";
import s from "./SalesDashboard.module.css";

type Day={
    date:string;orders:number;paid:number;unpaid:number;cancelled:number;cancelledValue:number;refundDue:number;
    collected:number;discount:number;tax:number;methods:Record<string,number>;
    top:{name:string;units:number}[];
    recent:{ref:string;time:string;mode:string;status:string;amount:number;payment:string}[];
};
type Report={outletId:string;asOf:string;kitchen:{PLACED:number;PREPARING:number;READY:number};days:Day[]};
const price=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const money=(n:number)=>price.format(n/100);
const clock=(v:string)=>new Date(v).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit",second:"2-digit"});
const date=(v:string)=>new Date(v+"T12:00:00Z").toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",month:"short",day:"numeric"});
type Props={outletId:string;outletName:string;owner:boolean};
export default function SalesDashboard(props:Props){
    const {userId}=useAuth();
    return <View key={JSON.stringify([userId,props.outletId])} {...props}/>;
}
function View({outletId,outletName,owner}:Props){
    const {getToken}=useAuth();
    const token=useRef(getToken);
    useEffect(()=>{token.current=getToken;},[getToken]);
    const [data,setData]=useState<Report|null>(null);
    const [choice,choose]=useState("");
    const [error,warn]=useState("");
    const [version,reload]=useState(0);
    useEffect(()=>{
        let closed=false,running=false;
        const ctrl=new AbortController();
        async function load(){
            if(closed||running||document.hidden)return;
            running=true;
            const limit=AbortSignal.timeout(15000);
            try{
                const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
                const key=await token.current();
                if(!base||!key)throw Error();
                const response=await fetch(base+"/api/outlets/"+outletId+"/pos/sales",{
                    headers:{Authorization:"Bearer "+key},cache:"no-store",signal:AbortSignal.any([ctrl.signal,limit])
                });
                if(closed)return;
                if(response.status===403||response.status===401){setData(null);warn("Sign in with owner or manager access.");return;}
                if(!response.ok)throw Error();
                const result:Report=await response.json();
                if(result.outletId!==outletId||!Array.isArray(result.days)||result.days.length!==7)throw Error();
                if(!closed){setData(result);warn("");}
            }catch{if(!closed)warn("Refresh failed. Any figures shown are from the last successful update.");}
            finally{running=false;}
        }
        void load();
        const timer=setInterval(load,30000);
        document.addEventListener("visibilitychange",load);
        return ()=>{closed=true;ctrl.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load);};
    },[outletId,version]);
    const d=data?.days.find(x=>x.date===choice)??data?.days[6];
    const k=data?.kitchen;
    const peak=Math.max(1,...(data?.days.map(x=>x.collected)??[]));
    return <div className={s.root}>
        <header><div><h2>{outletName}</h2><small>{data?"Updated "+clock(data.asOf)+" IST · Every 30 seconds":"Sales overview"}</small></div>
            <div className="flex flex-wrap gap-2">{owner&&<Offers key={"offers-"+outletId} outletId={outletId} outletName={outletName}/>}<Deliveries key={"delivery-"+outletId} outletId={outletId} outletName={outletName} /><Feedback key={"feedback-"+outletId} outletId={outletId} outletName={outletName} owner={owner} />{owner&&<LoyaltySettings key={"loyalty-"+outletId} outletId={outletId} outletName={outletName} />}{owner&&<Backups outletId={outletId} outletName={outletName} />}{owner&&<Expenses outletId={outletId} outletName={outletName} />}<Attendance outletId={outletId} outletName={outletName} /><Employees key={"employees-"+outletId} outletId={outletId} outletName={outletName} /><Ingredients outletId={outletId} /><OutletStock outletId={outletId} outletName={outletName} /><Purchases outletId={outletId} outletName={outletName} /><Recipes outletId={outletId} outletName={outletName} /><AddonMappings outletId={outletId} outletName={outletName} /><SalesReports outletId={outletId} outletName={outletName} /><CancellationLog key={"refunds-"+outletId} outletId={outletId} outletName={outletName} /><FoodCost outletId={outletId} outletName={outletName} /><InventoryReports outletId={outletId} outletName={outletName} /><StockTransfers key={outletId} outletId={outletId} outletName={outletName} /><StockAudits key={"audit-"+outletId} outletId={outletId} outletName={outletName} /><button type="button" onClick={()=>reload(n=>n+1)}>Refresh</button></div></header>
        <StockAlerts outletId={outletId} outletName={outletName} version={version} />
        {error&&<p role="alert">{error}</p>}
        {!data&&!error&&<p role="status">Loading sales…</p>}
        {data&&d&&k&&<>
            <div className={s.strip}><strong>Kitchen now · {k.PLACED+k.PREPARING+k.READY} active</strong>
                <span>New <b>{k.PLACED}</b></span><span>Preparing <b>{k.PREPARING}</b></span><span>Ready <b>{k.READY}</b></span></div>
            <h3>{date(d.date)} {d===data.days[6]?"· Today":""}</h3>
            <div className={s.metrics}>
                <article><span>Collected</span><strong>{money(d.collected)}</strong><small>{d.paid} paid orders</small></article>
                <article><span>Orders placed</span><strong>{d.orders}</strong><small>{d.unpaid} still unpaid</small></article>
                <article><span>Average paid bill</span><strong>{d.paid?money(Math.round(d.collected/d.paid)):"—"}</strong><small>Includes tax and delivery</small></article>
                <article><span>Cancelled orders</span><strong>{d.cancelled}</strong><small>{money(d.cancelledValue)} excluded</small></article>
            </div>
            {d.refundDue>0&&<p role="status">Refunds due on payments from this period · <strong>{money(d.refundDue)}</strong>. Collections exclude cancelled sales. Record returned amounts in Order history.</p>}
                <div className={s.panels}>
                <article><h3>Daily collections</h3><small>Choose a day to see its figures</small>
                    <div className={s.bars}>{data.days.map((x,i)=>
                        <button type="button" key={x.date} aria-pressed={x===d} title={money(x.collected)}
                            aria-label={date(x.date)+" "+money(x.collected)} onClick={()=>choose(i===6?"":x.date)}>
                            <i style={{height:Math.max(3,x.collected/peak*110)}}/>{date(x.date)}
                        </button>)}</div>
                </article>
                <article><h3>Payment breakdown</h3>
                    {Object.entries(d.methods).map(([m,n])=><div className={s.row} key={m}><span>{m}</span><b>{money(n)}</b></div>)}
                    <small>Tax {money(d.tax)} · Discounts {money(d.discount)}</small>
                </article>
            </div>
            <div className={s.panels}>
                <article><h3>Latest orders</h3>
                    {!d.recent.length&&<p>No orders placed on this day.</p>}
                    {d.recent.map(o=><div className={s.row} key={o.ref+o.time}>
                        <div><b>#{o.ref} · {o.mode}</b><small>{clock(o.time)} · {o.status.replaceAll("_"," ")}</small></div>
                        <div><b>{money(o.amount)}</b><small>{o.payment}</small></div>
                    </div>)}
                </article>
                <article><h3>Top items</h3><small>Units on paid orders</small>
                    {!d.top.length&&<p>No paid items on this day.</p>}
                    {d.top.map((p,i)=><div key={i} className={s.row}><span>{p.name}</span><b>× {p.units}</b></div>)}
                </article>
            </div>
            <small>Orders use placement date. Collections, tax, discounts and items use payment date. All dates are in IST.</small>
        </>}
    </div>;
}
