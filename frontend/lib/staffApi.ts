export async function staffApi<T>(token:string|null,path:string,method="GET",body?:unknown):Promise<T>{
    const base=process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/,"");
    if(!token||!base)throw Error("Check your session and API connection.");
    const response=await fetch(base+"/api/"+path,{method,cache:"no-store",
        headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    if(!response.ok)throw Error(data.message||"Request failed. Refresh and try again.");
    return data;
}
