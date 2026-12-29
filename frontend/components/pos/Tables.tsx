"use client";
import {printBill} from "./printClient";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState,useEffect} from "react";
import s from "./Payments.module.css";
import t from "./Tables.module.css";
type Row={_id:string;createdAt:string;status:string;snapshot:{payable:number;lines:{
    quantity:number;name:string;variant:{name:string};extras?:{name:string;portions:number}[]}[]}};
type Table={name:string;version:string;total:number;rows:Row[]};
type Data={cashOpen:boolean;outletId:string;manager:boolean;names:string[];rev:number;tables:Table[]};
type Props={outletId:string;outletName:string;blocked:boolean;choose:(name:string)=>void};
const money=(n:number)=>"₹"+(n/100).toFixed(2);
function duration(at:string,now:number){
    const minutes=Math.max(0,Math.floor((now-Date.parse(at))/60000));
    return (minutes>=60?Math.floor(minutes/60)+"h ":"")+minutes%60+"m";
}
export default function Tables({outletId,outletName,blocked,choose}:Props){
    const {getToken}=useAuth(),dialog=useRef<HTMLDialogElement>(null),lock=useRef(false);
    const [data,setData]=useState<Data|null>(null),[selected,select]=useState(""),[dest,target]=useState("");
    const [method,pay]=useState(""),[layout,edit]=useState<string|null>(null);
    const [message,notify]=useState(""),[error,warn]=useState(""),[busy,wait]=useState(false);
    const [now,tick]=useState(0),[review,setReview]=useState<{text:string;body:object}|null>(null);
    const tables=data?.tables??[],current=tables.find(x=>x.name===selected),to=tables.find(x=>x.name===dest);
    const occupied=tables.filter(x=>x.rows.length);
    function reset(){select("");target("");pay("");edit(null);setReview(null);warn("");notify("")}
    async function load(change?:{text:string;body:object},silent=false){
        if(lock.current)return;
        lock.current=true;if(!silent)wait(true);
        let saved="";
        try{
            const token=await getToken(),base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            if(!token||!base)throw Error("Sign in again.");
            async function request(body?:object){
                const response=await fetch(base+"/api/outlets/"+outletId+"/pos/tables",{
                    method:body?"POST":"GET",cache:"no-store",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                    body:body?JSON.stringify({...body,confirm:true}):undefined});
                const result=await response.json();
                if(!response.ok||result.outletId!==outletId)throw Error(result.message||"Refresh tables.");
                return result;
            }
            if(change){
                const result=await request(change.body);
                saved="Saved · "+change.text;
                if("kind" in change.body&&change.body.kind==="settle"&&result.group)
                    void printBill(outletId,outletName,getToken,result.group,"group",warn);
            }
            const next:Data=await request();
            if(!silent){reset();notify(saved)}
            setData(next);tick(Date.now());
        }catch(e){
            reset();setData(null);warn((saved?"Saved. ":change?"Check history before retrying. ":"")+
                (e instanceof Error?e.message:"Refresh tables."));
        }finally{lock.current=false;wait(false)}
    }
    useEffect(()=>{
        if(!data||selected||layout!==null||review||busy)return;
        const timer=setInterval(()=>{if(dialog.current?.open)void load(undefined,true)},20000);
        return ()=>clearInterval(timer);
    });
    return <>
        <button type="button" className={s.launch} onClick={()=>{reset();dialog.current?.showModal();void load()}}>Tables</button>
        <dialog ref={dialog} className={s.box+" "+t.floor} aria-label="Dine-in tables" onCancel={e=>{if(busy)e.preventDefault();else setData(null)}}>
            <header><div><h2 className="font-anton text-2xl">Dine-in tables</h2><small>{outletName} · IST</small></div>
                <button disabled={busy} onClick={()=>{setData(null);dialog.current?.close()}}>Close</button></header>
            {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
            {busy?<p role="status">Updating tables…</p>:review?<section className={t.card}>
                <strong>{review.text}</strong>
                <p>Check the table and amount before confirming.</p>
                <button onClick={()=>setReview(null)}>Back</button>
                <button className={s.primary} onClick={()=>load(review)}>Confirm</button>
            </section>:layout!==null&&data?<section>
                <label>Table labels in display order, separated by commas
                    <textarea rows={4} value={layout} onChange={e=>edit(e.target.value)}/></label>
                <small>Use 1–100 unique names. Keep all occupied tables.</small>
                <button onClick={reset}>Cancel</button>
                <button className={s.primary} onClick={()=>setReview({text:"Save table layout · "+layout,body:{kind:"layout",names:layout.split(","),rev:data.rev}})}>Review layout</button>
            </section>:current?<section>
                <nav><button onClick={()=>load()}>← All tables</button><strong>Table {current.name} · {money(current.total)}</strong></nav>
                {current.rows.map(o=><div key={o._id} className={t.card}>
                    <strong>#{o._id.slice(0,8).toUpperCase()} · {o.status.replaceAll("_"," ")} · {money(o.snapshot.payable)}</strong>
                    {o.snapshot.lines.map((l,i)=><div key={i}>{l.quantity} × {l.name} · {l.variant.name}
                        {l.extras?.map((e,j)=><small key={j}>+ {e.name} × {e.portions} per item</small>)}</div>)}
                </div>)}
                <small>Use Order history to edit individual orders or add items.</small>
                <label>Move or merge all bills
                    <select value={dest} onChange={e=>target(e.target.value)}><option value="">Select destination</option>
                        {tables.filter(x=>x!==current).map(x=><option key={x.name} value={x.name}>Table {x.name} · {x.rows.length?money(x.total):"Available"}</option>)}
                    </select></label>
                {to&&<button className={s.primary} onClick={()=>setReview({
                    text:(to.rows.length?"Merge":"Move")+" table "+current.name+" → "+to.name+" · Total "+money(current.total+to.total)+". Original receipts and tickets stay separate.",
                    body:{kind:to.rows.length?"merge":"move",source:selected,version:current.version,target:dest,targetVersion:to.version}})}>
                    Review {to.rows.length?"merge":"move"}</button>}
                <label>Record one payment for all bills
                    <select value={method} onChange={e=>pay(e.target.value)}><option value="">Choose method</option>
                        <option disabled={!data?.cashOpen}>Cash</option><option>UPI</option><option>Card</option></select></label>
                {!data?.cashOpen&&<p role="status">Open a shift in Cash register and refresh tables to accept cash.</p>}
                <small>Only record money already received. Use Payments &amp; receipts for change, split payments or individual bills.</small>
                {method&&<button className={s.primary} onClick={()=>setReview({
                    text:"Record "+money(current.total)+" already received by "+method+" for table "+selected+" · "+current.rows.length+" order(s). This releases the table.",
                    body:{kind:"settle",source:selected,version:current.version,method,amount:current.total}})}>Review payment</button>}
            </section>:<>
                <nav><button onClick={()=>load()}>Refresh</button>
                    {data?.manager&&<button onClick={()=>edit(data.names.join(", "))}>Edit layout</button>}</nav>
                {data&&<>
                    <div className={t.stats}><b>{tables.length-occupied.length} available</b><b>{occupied.length} occupied</b>
                        <b>{money(occupied.reduce((v,x)=>v+x.total,0))} unpaid</b></div>
                    <p>{blocked?"Finish or hold the current cart before starting a table.":"Choose an available table to start an order."}</p>
                    <div className={t.grid}>{tables.map(x=><button key={x.name} disabled={blocked&&!x.rows.length}
                        data-used={!!x.rows.length} onClick={()=>{
                            if(lock.current)return;
                            if(x.rows.length){select(x.name);notify("");tick(Date.now())}
                            else {choose(x.name);setData(null);dialog.current?.close()}
                        }}><strong>Table {x.name}</strong>
                        {x.rows.length?<><span>{money(x.total)}</span><small>{x.rows.length} bill(s) · {duration(x.rows[0].createdAt,now)}</small></>:<span>Available</span>}
                    </button>)}</div>
                    <small>Time since oldest unpaid order. Refreshes every 20 seconds. Tables release on payment or cancellation. Held carts do not reserve tables.</small>
                </>}
            </>}
        </dialog>
    </>
}
