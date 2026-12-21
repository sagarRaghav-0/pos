export const units=["g","ml","pcs"] as const;
export function permitted(role:string,write:boolean){
    return role==="OWNER"||(!write&&role==="MANAGER");
}
function label(value:unknown,max:number){
    if(typeof value!=="string"||value.length>300)return "";
    const clean=value.normalize("NFKC").replace(/\s+/gu," ").trim();
    return clean.length<=max && !/[\u0000-\u001f\u007f]/u.test(clean)?clean:"";
}
export function parseIngredient(raw:unknown,editing:boolean){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
    const allowed=editing?["name","category","active","version"]:["name","category","unit"];
    if(Object.keys(raw).some(k=>!allowed.includes(k)))return null;
    const r=raw as Record<string,unknown>;
    const name=label(r.name,80),category=label(r.category,40);
    if(!name||!category)return null;
    const fields={name,category,nameKey:name.toLowerCase()};
    if(editing){
        const {active,version}=r;
        if(typeof active!=="boolean"||typeof version!=="number"||!Number.isSafeInteger(version)||version<0)return null;
        return {editing:true as const,version,fields:{...fields,active}};
    }
    const unit=units.find(u=>u===r.unit);
    return unit?{editing:false as const,fields:{...fields,unit,active:true}}:null;
}
