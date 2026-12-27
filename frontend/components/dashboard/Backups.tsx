"use client";
import {useAuth} from "@clerk/nextjs";
import {useRef,useState} from "react";
import s from "./Expenses.module.css";

type Preview={token:string,until:string,created:string,total:number,branches:number,mode:string,counts:Record<string,number>};
type EventRow={at:string,event:string,mode?:string,target?:string,total?:number};
const local=(at:string)=>new Date(at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST";

export default function Backups({outletId,outletName}:{outletId:string,outletName:string}){
    const {getToken}=useAuth();
    const dialog=useRef<HTMLDialogElement>(null);
    const pass=useRef<HTMLInputElement>(null),repeat=useRef<HTMLInputElement>(null),upload=useRef<HTMLInputElement>(null);
    const [mode,setMode]=useState("business");
    const [tab,setTab]=useState("Download");
    const [busy,setBusy]=useState(false);
    const [preview,setPreview]=useState<Preview>();
    const [confirm,setConfirm]=useState("");
    const [history,setHistory]=useState<EventRow[]>([]);
    const [message,tell]=useState("");
    const [error,warn]=useState("");
    const [serial,reset]=useState(0);
    function clear(){
        reset(n=>n+1);setConfirm("");setPreview(undefined);setHistory([]);tell("");warn("");
    }
    async function run(task:string){
        if(busy)return;
        setBusy(true);warn("");tell("");
        try{
            const root=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
            const token=await getToken();
            if(!root||!token)throw Error("Check your login and API settings.");
            const api=new URL(root+"/api/outlets/"+outletId+"/pos/backups"+(task==="history"?"":"/"+task));
            if(api.protocol!=="https:"&&!["localhost","127.0.0.1","[::1]"].includes(api.hostname))throw Error("Use HTTPS or a local API for backups.");
            const headers:Record<string,string>={Authorization:"Bearer "+token};
            let body:BodyInit|undefined;
            const password=pass.current?.value||"";
            if(task==="export"){
                if(password.trim().length<12||password!==repeat.current?.value)throw Error("Enter matching passphrases of at least 12 characters.");
                headers["Content-Type"]="application/json";
                body=JSON.stringify({password,mode});
            }else if(task!=="history"){
                const file=upload.current?.files?.[0];
                if(!file||!password)throw Error("Choose the backup file and enter its passphrase.");
                if(file.size>256*1024*1024+52)throw Error("The backup is too large.");
                const data=new TextEncoder().encode(JSON.stringify({password,confirm,token:preview?.token}));
                const prefix=new ArrayBuffer(4);
                new DataView(prefix).setUint32(0,data.byteLength);
                headers["Content-Type"]="application/octet-stream";
                body=new Blob([prefix,data,file],{type:headers["Content-Type"]});
            }
            const response=await fetch(api,{headers,body,method:body?"POST":"GET",cache:"no-store"});
            if(!response.ok){
                const reason=await response.json().catch(()=>null);
                throw Error(reason?.message||"Request failed. Check the API and file size.");
            }
            if(task==="history"){setHistory((await response.json()).events);return}
            if(task==="export"){
                if(!response.headers.get("content-type")?.startsWith("application/octet-stream"))throw Error("Unexpected download response.");
                const file=await response.blob();
                const href=URL.createObjectURL(file),link=document.createElement("a");
                link.href=href;link.download="PizzaCafe-"+mode+"-"+outletId.slice(-6)+"-"+new Date().toISOString().replace(/[:.]/g,"-")+".pcbak";
                link.click();setTimeout(()=>URL.revokeObjectURL(href),60000);
                clear();tell("Download requested. Check your Downloads folder and verify the saved file with Preview.");
            }else if(task==="preview"){
                setPreview(await response.json());setConfirm("");
            }else{
                const info=await response.json();
                clear();tell("Recovery copy ready · "+info.target+". The live database is unchanged.");
            }
        }catch(e){
            warn(e instanceof Error?e.message:"Operation failed. Check history before retrying.");
            if(task==="restore"||task==="preview"){setPreview(undefined);setConfirm("")}
        }finally{setBusy(false)}
    }
    return <>
        <button type="button" onClick={()=>{setTab("Download");setMode("business");dialog.current?.showModal()}}>Backups</button>
        <dialog className={s.box} ref={dialog} onClose={clear} onCancel={e=>{if(busy)e.preventDefault()}} aria-label="Backup and recovery">
            <div className={s.line}><div><h2>Backup & recovery</h2><small>{outletName} · Owner only</small></div>
                <button disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
            <fieldset disabled={busy}>
                <nav className={s.actions}>{["Download","Preview & restore","History"].map(t=>
                    <button key={t} aria-pressed={tab===t} onClick={()=>{clear();setTab(t);if(t==="History")void run("history")}}>{t}</button>)}</nav>
                {error&&<p role="alert">{error}</p>}
                {message&&<p role="status">{message}</p>}
                {busy&&<p role="status">Working… Keep this window open.</p>}
                <div key={serial}>
                {tab==="Download"?<>
                    <label>Backup scope<select value={mode} onChange={e=>setMode(e.target.value)}>
                        <option value="business">Full business · all outlets</option>
                        <option value="outlet">Selected outlet · {outletName}</option>
                    </select></label>
                    <p>{mode==="business"?"Includes all branches, menu, inventory, orders, employees, payroll, register and financial records.":"Includes shared catalogue and settings, this branch’s records and related transfers. For review only. Choose full business for disaster recovery."}</p>
                    <p>Encrypted file · up to 256 MiB or 500,000 records. External images stay with the image provider. Clerk accounts and server secrets are excluded.</p>
                    <div className={s.fields}>
                        <label>New backup passphrase<input ref={pass} type="password" autoComplete="new-password" placeholder="At least 12 characters"/></label>
                        <label>Repeat passphrase<input ref={repeat} type="password" autoComplete="new-password"/></label>
                    </div>
                    <p>Use a unique passphrase. Store it separately from the file. A lost passphrase cannot be reset.</p>
                    <button className={s.save} onClick={()=>run("export")}>Download encrypted backup</button>
                </>:tab==="History"?<>
                    <p>Latest 30 events for this outlet and the full business. Generation does not confirm a file was saved.</p>
                    {!busy&&!history.length&&!error&&<p>No recorded operations.</p>}
                    {history.map((e,i)=><section className={s.card} key={i}><div className={s.line}><b>{e.event}</b><small>{local(e.at)}</small></div>
                        <small>{e.mode} {e.total!=null&&" · "+e.total+" records"} {e.target}</small></section>)}
                    <button onClick={()=>run("history")}>Refresh history</button>
                </>:<>
                    <p>Preview validates the file without restoring records. A confirmed restore creates a separate database on the same MongoDB deployment and needs extra storage.</p>
                    <label>Encrypted backup<input type="file" accept=".pcbak" ref={upload} onChange={()=>{setPreview(undefined);setConfirm("")}}/></label>
                    <label>Backup passphrase<input ref={pass} type="password" autoComplete="off" onChange={()=>{setPreview(undefined);setConfirm("")}}/></label>
                    <button onClick={()=>run("preview")}>Preview backup</button>
                    {preview&&<section className={s.card}>
                        <h3>Verified · {preview.mode==="business"?"Full business":"Outlet only"}</h3>
                        <p>{local(preview.created)} · {preview.branches} outlet(s) · {preview.total} records</p>
                        <details><summary>Records by type</summary>{Object.entries(preview.counts).map(([key,n])=><div className={s.line} key={key}><span>{key.replace(/^Cafe/,"").replace(/([a-z])([A-Z])/g,"$1 $2")}</span><b>{n}</b></div>)}</details>
                        <p>Live orders and balances will stay unchanged. Confirmation expires at {local(preview.until)}.</p>
                        <label>Type RESTORE COPY to continue<input value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="off"/></label>
                        <button disabled={confirm!=="RESTORE COPY"} className={s.save} onClick={()=>run("restore")}>Create recovery copy</button>
                    </section>}
                </>}
                </div>
            </fieldset>
        </dialog>
    </>
}
