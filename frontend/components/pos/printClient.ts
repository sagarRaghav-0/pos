import {receipt,kot,type Slip,type Preferences,type KitchenSlip} from "./slips";
import type {Order} from "./Payments";
type Token=()=>Promise<string|null>;
type Result={canEdit:boolean;version:number;settings:Preferences};
async function request(outlet:string,token:Token,path:string,body?:object){
    const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,""),auth=await token();
    if(!base||!auth)throw Error("Check your sign-in and API settings.");
    const r=await fetch(base+"/api/outlets/"+outlet+"/pos/printing"+path,{
        method:body?"PUT":"GET",cache:"no-store",headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
    const data=await r.json();
    if(!r.ok||data.outletId!==outlet)throw Error(data.message||"Unable to verify outlet.");
    return data;
}
export function preferences(outlet:string,token:Token,body?:object):Promise<Result>{
    return request(outlet,token,"/",body);
}
export function styleSheet(width:number){
    const mm=width===58?58:80;
    return `@page{margin:0;size:auto}
    *{box-sizing:border-box}body{margin:0;background:#eee9e3;color:black;font: ${mm===58?10:11}pt/1.33 Arial,sans-serif;font-variant-numeric:tabular-nums}
    article{margin:10px auto;background:white;padding:4mm ${mm===58?5:4}mm;width:${mm}mm;max-width:100%;break-after:page}
    article:last-child{break-after:auto}
    img{display:block;margin:0 auto 2mm;max-height:19mm;max-width:30mm}
    div{margin:1mm 0;overflow-wrap:anywhere;break-inside:avoid}
    .pair{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 2mm;justify-content:space-between}
    span{min-width:0}b{margin-left:auto;max-width:100%}
    .title,.center{text-align:center}.title,.total{font-size:1.17em;font-weight:bold}
    .item{font-weight:bold;break-after:avoid}.small{padding-left:2mm;font-size:.94em}
    .rule{border-top:1px dashed black;margin:2mm 0}
    @media print{body{background:white}article{margin:0 auto}}`;
}
// Only generated stylesheet rules and text nodes enter the print document.
export function renderSlips(doc:Document,slips:Slip[]){
    const css=doc.createElement("style");
    css.textContent=styleSheet(slips[0].width);
    doc.head.append(css);
    doc.title="Pizza Café POS";
    for(const slip of slips){
        const page=doc.createElement("article");
        if(slip.logo){
            const img=doc.createElement("img");img.alt="Logo";img.src=slip.logo;page.append(img);
        }
        for(const line of slip.lines){
            const row=doc.createElement("div");row.className=line.style??"";
            if(line.right!==undefined){
                row.classList.add("pair");
                const label=doc.createElement("span"),value=doc.createElement("b");
                label.textContent=line.text;value.textContent=line.right;row.append(label,value);
            }else row.textContent=line.text;
            page.append(row);
        }
        doc.body.append(page);
    }
}
export function preview(slips:Slip[],automatic=false,enabled=true){
    if(!slips.length)return;
    const modal=document.createElement("dialog");
    modal.setAttribute("aria-label","Print preview");
    modal.style.cssText="margin:auto;border:1px solid #ddd;background:#fff8ee;color:#242424;width:min(95vw,470px);border-radius:18px;padding:16px;box-shadow:0 8px 64px #0005";
    const head=document.createElement("strong"),info=document.createElement("p");
    head.textContent="Print preview · "+slips[0].width+" mm · "+slips.length+" slip(s)";
    info.textContent=enabled?"Select matching paper, 100% scale and no margins. Turn off headers and footers.":"Printing disabled. Sample preview only.";
    info.style.cssText="font-size:13px;margin:8px 0";
    const frame=document.createElement("iframe");
    frame.title="Paper preview";frame.style.cssText="display:block;width:100%;height:55dvh;border:0;border-radius:10px";
    const close=document.createElement("button"),print=document.createElement("button");
    for(const btn of [close,print]){btn.type="button";btn.style.cssText="cursor:pointer;padding:10px 14px;margin:10px 6px 0 0;border-radius:10px;font-weight:bold;background:#fff;border:1px solid #ddd"}
    close.textContent="Close";print.textContent="Print / Save PDF";print.style.background="#c72222";print.style.color="#fff";
    close.onclick=()=>modal.close();modal.onclose=()=>modal.remove();
    modal.append(head,info,frame,close);if(enabled)modal.append(print);
    document.body.append(modal);
    try{
        modal.showModal();
        const doc=frame.contentDocument;
        if(!doc)throw Error("Preview unavailable.");
        renderSlips(doc,slips);
        const send=()=>{
            if(!modal.open||!frame.contentWindow||!enabled)return;
            try{frame.contentWindow.focus();frame.contentWindow.print()}
            catch{info.textContent="Browser printing unavailable. Open in a desktop browser."}
        };
        print.disabled=true;
        Promise.all(Array.from(doc.images,img=>img.decode())).then(()=>{
            print.disabled=false;
            if(automatic&&enabled)window.setTimeout(send,150);
        }).catch(()=>{info.textContent="Logo unavailable. Remove or replace the logo in printer settings."});
        print.onclick=send;
    }catch(e){modal.remove();throw e}
}
export async function printBill(outlet:string,name:string,token:Token,id:string,mode:"auto"|"copy"|"bill"|"group",error:(s:string)=>void){
    try{
        const {settings:p}=await preferences(outlet,token);
        const auto=mode==="auto"||mode==="group";
        if(!p.receipts){if(!auto)error("Receipt printing is disabled for this outlet.");return}
        if(auto&&!p.autoReceipt)return;
        const result=await request(outlet,token,"/bill/"+encodeURIComponent(id)+(mode==="group"?"?group=1":""));
        const rows:Order[]=result.rows;
        if(!rows.length||rows.some(o=>mode==="group"?o.payment?.tableGroup!==id:o._id!==id))throw Error();
        preview(rows.map(o=>receipt(o,p,name,mode==="copy")),auto);
        return true;
    }catch{error("Print preview unavailable. Check order history before reprinting.")}
}
export async function printTickets(outlet:string,name:string,token:Token,rows:KitchenSlip[],automatic:boolean,error:(s:string)=>void){
    try{
        const {settings:p}=await preferences(outlet,token);
        if(!p.kitchen){if(!automatic)error("Kitchen printing is disabled for this outlet.");return}
        if(automatic&&!p.autoKitchen)return;
        preview(rows.map(row=>kot(row,p,name)),automatic);
    }catch{error("Ticket preview unavailable. Refresh Kitchen and try printing manually.")}
}
