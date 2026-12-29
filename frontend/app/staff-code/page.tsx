"use client";
import {useAuth,UserButton} from "@clerk/nextjs";
import Link from "next/link";
import {useState} from "react";
import {staffApi} from "../../lib/staffApi";

export default function StaffCode(){
    const {getToken,userId}=useAuth();
    const [code,setCode]=useState<{code:string,expires:string,uid:string}>();
    const [error,setError]=useState("");
    const [busy,setBusy]=useState(false);
    async function generate(){
        if(!userId||busy)return;
        setBusy(true);setError("");setCode(undefined);
        try{
            const data=await staffApi<{code:string,expires:string}>(await getToken(),"onboarding/staff-code","POST");
            setCode({...data,uid:userId});
        }catch{setError("Unable to create your code. Check your connection and try again.")}
        finally{setBusy(false)}
    }
    return <main className="min-h-screen bg-[#fff8ee] grid place-items-center p-5 text-stone-900">
        <section className="w-full max-w-md rounded-3xl bg-white p-7 shadow-lg space-y-5">
            <div className="flex justify-between items-center"><h1 className="text-3xl font-bold">Join your café</h1><UserButton/></div>
            <p>Show your code privately to your café owner. They’ll use it to assign you to one outlet.</p>
            {code&&code.uid===userId&&<div className="bg-stone-900 rounded-xl p-4 text-white text-center">
                <strong className="block font-mono text-xl">{code.code}</strong>
                Valid once until {new Date(code.expires).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST
            </div>}
            <p className="text-sm">Each code lasts 10 minutes. Generating a new code replaces the previous one.</p>
            {error&&<p role="alert">{error}</p>}
            <button disabled={busy||!userId} onClick={generate} className="w-full rounded-xl p-3 bg-[#c32222] text-white font-bold">{busy?"Creating…":"Generate staff code"}</button>
            <p>Once your owner saves your assignment, continue to your outlets.</p>
            <Link className="underline font-bold" prefetch={false} href="/">Continue to my outlets →</Link>
        </section>
    </main>
}
