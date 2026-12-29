"use client";
import {useAuth,UserButton} from "@clerk/nextjs";
import Link from "next/link";
import {Suspense,useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import {staffApi} from "../../lib/staffApi";

type Work={outlet:string,name:string,role:string,duty:string,
    jobs:{id:string,name:string,stage:string,phone:string,address:string}[]};

function Assignment({outlet}:{outlet:string}){
    const {getToken}=useAuth();
    const [work,setWork]=useState<Work>();
    const [error,setError]=useState(false);
    const [revision,reload]=useState(0);
    useEffect(()=>{
        let current=true;
        async function load(){
            try{
                const data=await staffApi<Work>(await getToken(),"onboarding/outlets/"+outlet+"/my-work");
                if(current){setWork(data);setError(false)}
            }catch{if(current){setWork(undefined);setError(true)}}
        }
        void load();
        const timer=setInterval(()=>reload(n=>n+1),30000);
        return ()=>{current=false;clearInterval(timer)};
    },[getToken,outlet,revision]);
    return <main className="min-h-screen bg-[#fff8ee] p-5 text-stone-900">
        <section className="mx-auto max-w-xl space-y-4">
            <header className="flex items-center justify-between"><h1 className="text-3xl font-bold">My work</h1><UserButton/></header>
            <div className="flex items-center gap-5">
                <button className="rounded-xl bg-red-700 px-4 py-2 font-bold text-white" onClick={()=>reload(n=>n+1)}>Refresh</button>
                <Link prefetch={false} href="/" className="underline">My outlets</Link>
            </div>
            {error?<p role="alert">Unable to load your work. Check your connection or ask the owner to verify your role.</p>:!work?<p>Loading assignment…</p>:<>
                <article className="rounded-2xl bg-stone-900 p-5 text-white">
                    <h2 className="text-xl font-bold">{work.name} · {work.role}</h2>
                    <p>{work.outlet}</p><p className="mt-4 break-words">{work.duty||"No duty note yet."}</p>
                </article>
                {work.role==="DELIVERY"&&<h2 className="text-xl font-bold">Active deliveries ({work.jobs.length})</h2>}
                {work.jobs.map(job=><article key={job.id} className="rounded-2xl bg-white p-5 shadow-sm">
                    <strong>#{job.id.slice(0,8).toUpperCase()} · {job.stage}</strong>
                    <p>{job.name}</p><p>{job.phone}</p><p>{job.address}</p>
                </article>)}
            </>}
        </section>
    </main>
}
function Staff(){
    const {userId,isLoaded}=useAuth();
    const outlet=useSearchParams().get("outlet")||"";
    if(!isLoaded)return <p>Loading…</p>;
    if(!userId||!/^[a-f0-9]{24}$/i.test(outlet))return <Link prefetch={false} href="/">Return to my outlets</Link>;
    return <Assignment key={userId+outlet} outlet={outlet}/>;
}
export default function Page(){return <Suspense fallback={<p>Loading…</p>}><Staff/></Suspense>}
