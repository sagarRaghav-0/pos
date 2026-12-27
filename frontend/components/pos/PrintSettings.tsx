"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import {preferences,preview} from "./printClient";
import {sampleSlip,type Preferences} from "./slips";
import s from "./Payments.module.css";
import t from "./PrintSettings.module.css";

async function logoData(file:File){
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>3000000)
        throw Error("Choose a PNG, JPEG or WebP up to 3 MB.");
    const img=await createImageBitmap(file);
    try{
        for(const limit of [280,180,112]){
            const scale=Math.min(1,limit/Math.max(img.width,img.height));
            const c=document.createElement("canvas");
            c.width=Math.max(1,Math.round(scale*img.width));c.height=Math.max(1,Math.round(scale*img.height));
            const ctx=c.getContext("2d");
            if(!ctx)throw Error("Unable to resize logo.");
            ctx.drawImage(img,0,0,c.width,c.height);
            const result=c.toDataURL("image/png");
            if(result.length<=60000)return result;
        }
        throw Error("Use a simpler logo.");
    }finally{img.close()}
}
export default function PrintSettings({outletId,outletName}:{outletId:string;outletName:string}){
    const {getToken}=useAuth(),modal=useRef<HTMLDialogElement>(null);
    const [data,set]=useState<Awaited<ReturnType<typeof preferences>>|null>(null);
    const [busy,wait]=useState(false),[message,say]=useState("");
    const p=data?.settings;
    async function load(save=false){
        wait(true);say("");
        try{
            set(await preferences(outletId,getToken,save?{settings:p,version:data?.version}:undefined));
            if(save)say("Outlet settings saved.");
        }catch(e){say(e instanceof Error?e.message:"Settings unavailable. Reload before retrying.")}
        finally{wait(false)}
    }
    function change(patch:Partial<Preferences>){
        if(data){set({...data,settings:{...data.settings,...patch}});say("Unsaved changes.")}
    }
    async function upload(file:File){
        wait(true);
        try{change({logo:await logoData(file)})}catch(e){say(e instanceof Error?e.message:"Check logo file.")}
        finally{wait(false)}
    }
    function test(kitchen:boolean){
        if(!p)return;
        try{preview([sampleSlip(p,outletName,kitchen)],false,kitchen?p.kitchen:p.receipts)}
        catch{say("Preview unavailable. Try another browser.")}
    }
    return <>
        <button type="button" className={s.launch} onClick={()=>{set(null);modal.current?.showModal();void load()}}>Printer settings</button>
        <dialog ref={modal} className={s.box+" "+t.panel} aria-label="Printer settings" onCancel={e=>{if(busy)e.preventDefault()}}>
            <header><div><h2 className="font-anton text-2xl">Printer settings</h2><small>{outletName}</small></div>
                <button disabled={busy} onClick={()=>modal.current?.close()}>Close</button></header>
            {busy&&<p role="status">Please wait…</p>}
            {p&&<>
                {!data?.canEdit&&<p>Only an owner or manager can change these settings.</p>}
                <fieldset disabled={busy||!data?.canEdit}>
                    <div className={t.grid}>
                        {(["receipts","kitchen"] as const).map(k=>{
                            const customer=k==="receipts",width=customer?"width":"kitchenWidth",auto=customer?"autoReceipt":"autoKitchen";
                            return <section key={k}>
                                <label><input type="checkbox" checked={p[k]} onChange={e=>change({[k]:e.target.checked,[auto]:e.target.checked&&p[auto]})}/>
                                    {customer?"Customer bills":"Kitchen tickets"}</label>
                                <label>Paper width<select value={p[width]} onChange={e=>change({[width]:Number(e.target.value)})}>
                                    <option value={58}>58 mm</option><option value={80}>80 mm</option></select></label>
                                <label><input type="checkbox" disabled={!p[k]} checked={p[auto]} onChange={e=>change({[auto]:e.target.checked})}/>
                                    {customer?"Print after payment":"Print new tickets"}</label>
                            </section>
                        })}
                    </div>
                    <small>Automatic printing opens the browser dialog. For kitchen printing, keep one Kitchen screen active per outlet to avoid duplicate copies.</small>
                    <h3>Receipt branding</h3>
                    {([["name","Café name",64],["address","Address",180],["phone","Phone",32],["gstin","GSTIN (optional)",15],["footer","Receipt footer",120]] as const)
                        .map(([key,label,max])=><label key={key}>{label}<input value={p[key]} maxLength={max} placeholder={key==="name"?outletName:""}
                            onChange={e=>change({[key]:e.target.value})}/></label>)}
                    <label>Logo · PNG, JPEG or WebP<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
                        const file=e.target.files?.[0];e.target.value="";if(file)void upload(file);
                    }}/></label>
                    {p.logo&&<button onClick={()=>change({logo:""})}>Remove logo</button>}
                </fieldset>
                <nav><button disabled={busy} onClick={()=>test(false)}>Preview receipt</button><button disabled={busy} onClick={()=>test(true)}>Preview KOT</button></nav>
            </>}
            {message&&<p role="status">{message}</p>}
            {data?.canEdit&&<button className={s.primary} disabled={busy} onClick={()=>load(true)}>Save outlet settings</button>}
            <button disabled={busy} onClick={()=>load()}>Reload saved settings</button>
        </dialog>
    </>
}
