"use client";

import { useAuth } from "@clerk/nextjs";
import { Clock3, RefreshCw, Printer, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import s from "./KitchenBoard.module.css";

const stages = ["PLACED","PREPARING","READY"] as const;
type Stage = typeof stages[number];
const titles = { PLACED:"New", PREPARING:"Preparing", READY:"Ready" };
const actions = { PLACED:"Start preparing", PREPARING:"Mark ready", READY:"Hand off" };
type Ticket = {orderId:string;round:number;editNo?:number;id:string;status:Stage;createdAt:string;mode:string;table:string;
    lines:{quantity:number;size:string;name:string;extras:{name:string;portions:number}[]}[]};
type Board = {tickets:Ticket[];canUpdate:boolean;time:number};
const clock = new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"});
type Props = { outletId:string; outletName:string };

export default function KitchenBoard({outletId,outletName}:Props){
    const {getToken}=useAuth();
    const token=useRef(getToken);
    const [board,setBoard]=useState<Board|null>(null);
    const [error,setError]=useState("");
    const [notice,setNotice]=useState("");
    const [busy,setBusy]=useState("");
    const [filter,setFilter]=useState<Stage|"All">("All");
    const [confirm,setConfirm]=useState("");
    const run=useRef<(ticket?:Ticket)=>void>(()=>{});
    useEffect(()=>{token.current=getToken;},[getToken]);
    function printTicket(t:Ticket) {
        const page=window.open("", "_blank", "width=430,height=640");
        if(!page){setNotice("Allow pop-ups to print this ticket.");return;}
        const ref="#"+t.id.slice(0,8).toUpperCase();
        const doc=page.document;
        doc.title="Kitchen "+ref;
        const style=doc.createElement("style");
        style.textContent="@page{margin:3mm}body{font:14px monospace;margin:0;max-width:70mm;overflow-wrap:anywhere}h2{font-size:19px}h3{border-top:1px dashed;padding-top:8px;margin-bottom:5px}p{margin:5px 0}";
        doc.head.appendChild(style);
        function add(tag:string,label:string){
            const node=doc.createElement(tag);
            node.textContent=label;
            doc.body.appendChild(node);
        }
        add("h2","KOT "+ref);
        if(t.round>1)add("p","Addition · Order #"+t.orderId.slice(0,8).toUpperCase());
        add("p",outletName+" · "+clock.format(new Date(t.createdAt)));
        add("h3",t.mode+(t.table?" · Table "+t.table:""));
        for(const line of t.lines){
            add("h3",line.quantity+" × "+line.name+" · "+line.size);
            for(const x of line.extras)add("p","+ "+x.name+" × "+x.portions+" per item");
        }
        doc.close();
        page.focus();
        page.onafterprint=()=>page.close();
        page.print();
    }
    useEffect(()=>{
        let disposed=false;
        let controller:AbortController|undefined;
        let saving=false;
        const url=(process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/,"")+"/api/outlets/"+outletId+"/pos/kitchen";
        async function refresh(ticket?:Ticket){
            if(disposed || saving || (controller && !ticket))return;
            if(ticket){controller?.abort();saving=true;setBusy(ticket.id);setNotice("");setConfirm("");}
            const ctrl=new AbortController();
            controller=ctrl;
            const timeout=setTimeout(()=>ctrl.abort(),15000);
            async function request(change?:Ticket){
                const bearer=await token.current();
                if(!bearer)throw Error("Sign in again.");
                const response=await fetch(url+(change?"/"+change.id:""),{
                    method:change?"PATCH":"GET",signal:ctrl.signal,cache:"no-store",
                    headers:{Authorization:"Bearer "+bearer,...(change&&{"Content-Type":"application/json"})},
                    body:change?JSON.stringify({from:change.status,orderId:change.orderId,editNo:change.editNo??0}):undefined,
                });
                const data=await response.json().catch(()=>null);
                if(!response.ok || data?.success!==true || data.outletId!==outletId){
                    if(!disposed && (response.status===401 || response.status===403))setBoard(null);
                    throw Error(data?.message || "Kitchen request failed.");
                }
                return data;
            }
            try{
                if(ticket){
                    try{
                        await request(ticket);
                        if(!disposed)setNotice("#"+ticket.id.slice(0,8).toUpperCase()+(ticket.status==="READY"?" handed off.":" updated."));
                    }catch(e){
                        if(!disposed)setNotice(e instanceof Error?e.message:"Update unconfirmed. Refresh the board.");
                    }
                }
                const data=await request();
                if(!Array.isArray(data.tickets))throw Error("Unexpected ticket list.");
                if(!disposed && controller===ctrl){
                    setBoard({tickets:data.tickets,canUpdate:data.canUpdate===true,time:Date.now()});
                    setError("");
                }
            }catch(e){
                if(!disposed && controller===ctrl)setError(e instanceof Error?e.message:"Connection lost.");
            }finally{
                clearTimeout(timeout);
                if(controller===ctrl){controller=undefined;saving=false;if(!disposed)setBusy("");}
            }
        }
        run.current=refresh;
        const tick=()=>{if(!document.hidden)void refresh();};
        void refresh();
        const interval=setInterval(tick,5000);
        document.addEventListener("visibilitychange",tick);
        return ()=>{disposed=true;clearInterval(interval);document.removeEventListener("visibilitychange",tick);controller?.abort();};
    },[outletId]);
    const tickets=board?.tickets??[];
    const columns=filter==="All"?stages:[filter];
    return <section className={s.board} aria-label="Kitchen tickets">
        <header className={s.top}>
            <div><h2 className="font-anton text-2xl">Kitchen tickets</h2><p>{outletName} · {tickets.length} active</p></div>
            <div className={s.tools}>
                <span>{board?"Updated "+clock.format(board.time)+" · every 5s":"Connecting…"}</span>
                <button type="button" disabled={!!busy} onClick={()=>run.current()}><RefreshCw size={16}/> Refresh</button>
            </div>
        </header>
        <div className={s.filters}>{(["All",...stages] as const).map(key=>
            <button type="button" key={key} aria-pressed={filter===key} onClick={()=>{setFilter(key);setConfirm("");}}>
                {key==="All"?"All tickets":titles[key]} · {key==="All"?tickets.length:tickets.filter(t=>t.status===key).length}
            </button>)}</div>
        {error && <p role="alert" className="mb-3 text-tomato">{error} Updates paused until the next successful refresh.</p>}
        {notice && <p role="status" className="mb-3 font-bold">{notice}</p>}
        {board && !board.canUpdate && <p>View only</p>}
        {board && <div className={s.columns} data-all={filter==="All"}>
            {columns.map(stage=>{
                const rows=tickets.filter(t=>t.status===stage);
                return <section key={stage} className={s.lane} data-stage={stage}>
                    <h3>{titles[stage]} <span>{rows.length}</span></h3>
                    {!rows.length && <p className={s.empty}>No {titles[stage].toLowerCase()} tickets</p>}
                    <div className={s.list}>{rows.map(t=>{
                        const mins=Math.max(0,Math.floor((board.time-Date.parse(t.createdAt))/60000));
                        return <article key={t.id} className={s.ticket}>
                            <div className={s.meta}><strong>#{t.id.slice(0,8).toUpperCase()}</strong>{t.round>1&&<small>Additional items · Order #{t.orderId.slice(0,8).toUpperCase()}</small>}
                                <span><Clock3 size={14}/>{mins} min</span>
                                <button type="button" aria-label="Print kitchen ticket" onClick={()=>printTicket(t)}><Printer size={17}/></button>
                            </div>
                            <h4>{t.mode==="Dine-in"?"Table "+t.table:t.mode}</h4>
                            <p>{outletName} · {clock.format(new Date(t.createdAt))}</p>
                            <ul>{t.lines.map((line,i)=><li key={i}>
                                <b>{line.quantity} × {line.name}</b><div>{line.size}</div>
                                {!!line.extras.length && <div className={s.extras}><strong>Per item</strong>
                                    {line.extras.map((x,j)=><div key={j}>+ {x.name} × {x.portions}</div>)}</div>}
                            </li>)}</ul>
                            {board.canUpdate && <footer>
                                <button className={s.action} type="button" disabled={!!busy || !!error} onClick={()=>{
                                    if(stage==="READY" && confirm!==t.id)setConfirm(t.id);
                                    else run.current(t);
                                }}>{busy===t.id?"Saving…":confirm===t.id?"Confirm handoff":actions[stage]} <ArrowRight size={17}/></button>
                                {confirm===t.id && <button type="button" onClick={()=>setConfirm("")}>Cancel</button>}
                            </footer>}
                        </article>;
                    })}</div>
                </section>;
            })}
        </div>}
    </section>;
}
