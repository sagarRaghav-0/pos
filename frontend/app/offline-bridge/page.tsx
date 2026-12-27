"use client";
import {useAuth} from "@clerk/nextjs";
import {useEffect} from "react";
import {loadMenu} from "../../components/pos/menu";
import {requestRules} from "../../components/pos/RuleEditor";

// The static terminal never receives a Clerk token. Recheck the active session on every call.
export default function OfflineBridge(){
    const {userId,isLoaded,getToken}=useAuth();
    useEffect(()=>{
        if(!isLoaded || window.parent===window)return;
        const origin=location.origin;
        async function receive(e:MessageEvent){
            if(e.origin!==origin || e.source!==window.parent || e.data?.type!=="cafe-request")return;
            const {id,outlet,actor,op,body}=e.data;
            const reply=(result:unknown)=>window.parent.postMessage({type:"cafe-response",id,result},origin);
            try{
                const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
                if(!base || !userId || actor!==userId || !/^[a-f0-9]{24}$/i.test(outlet))throw Error();
                const token=await getToken();
                if(!token || JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).sub!==actor) throw Error();
                const signal=AbortSignal.timeout(15000);
                if(op==="catalog"){
                    const auth=async()=>token;
                    const [menu,policy]=await Promise.all([loadMenu(outlet,auth,signal),requestRules(outlet,auth,undefined,signal)]);
                    reply({ok:true,data:{menu,rules:policy.rules}});return;
                }
                if(op!=="orders" && op!=="quote")return;
                const response=await fetch(base+"/api/outlets/"+outlet+"/pos/"+op,{
                    method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                    cache:"no-store",signal,body:JSON.stringify(body)
                });
                const json=await response.json();
                reply({ok:response.ok && json?.success===true,status:response.status,data:json?.data,
                    rejected:json?.success===false,message:json?.message});
            }catch{reply({ok:false});}
        }
        window.addEventListener("message",receive);
        window.parent.postMessage({type:"cafe-ready"},origin);
        return ()=>window.removeEventListener("message",receive);
    },[isLoaded,userId,getToken]);
    return null;
}
