import {createCipheriv,createDecipheriv,createHash,randomBytes,scrypt} from "node:crypto";

export const limit=256*1024*1024;
const magic=Buffer.from("PIZZA25A");
export class ArchiveError extends Error{}
export function verify(value:unknown,message="Invalid or unsupported backup."):asserts value{
    if(!value)throw new ArchiveError(message);
}
export function fingerprint(file:Buffer){return createHash("sha256").update(file).digest("hex")}
function key(password:unknown,salt:Buffer){
    verify(typeof password==="string"&&password.trim().length>=12&&Buffer.byteLength(password)<=256,
        "Use a passphrase of at least 12 characters and at most 256 bytes.");
    return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024},
        (error,result)=>error?reject(error):resolve(result)));
}
export async function seal(data:Buffer,password:unknown){
    verify(data.length>0&&data.length<=limit,"Backup exceeds 256 MiB. Use an outlet backup or a database snapshot.");
    const salt=randomBytes(16),iv=randomBytes(12),header=Buffer.concat([magic,salt,iv]);
    const secret=await key(password,salt);
    try{
        const cipher=createCipheriv("aes-256-gcm",secret,iv);
        cipher.setAAD(header);
        return Buffer.concat([header,cipher.update(data),cipher.final(),cipher.getAuthTag()]);
    }finally{secret.fill(0)}
}
export async function unseal(file:Buffer,password:unknown){
    verify(file.length>52&&file.length<=limit+52&&file.subarray(0,8).equals(magic));
    const secret=await key(password,file.subarray(8,24));
    try{
        const cipher=createDecipheriv("aes-256-gcm",secret,file.subarray(24,36));
        cipher.setAAD(file.subarray(0,36));cipher.setAuthTag(file.subarray(-16));
        return Buffer.concat([cipher.update(file.subarray(36,-16)),cipher.final()]);
    }catch{throw new ArchiveError("Incorrect passphrase or damaged backup.")}
    finally{secret.fill(0)}
}

export const models={
    Business:"business",Outlet:"outlet",FirstSetup:"shared",BusinessBillingRules:"rules",
    Category:"shared",Product:"shared",AddonGroup:"shared",CafeIngredient:"shared",CafeSupplier:"shared",
    CafeRecipe:"shared",CafeAddonMapping:"shared",Employee:"branch",StaffChange:"branch",CafeAttendance:"branch",
    OutletProductSetting:"branch",OutletAddonSetting:"branch",CafeOutletStock:"branch",CafePurchase:"branch",
    CafeAdjustment:"branch",CafeStockAudit:"branch",CafeDeductionPolicy:"branch",CafeKitchenMovement:"branch",
    CafeTransfer:"transfer",CafeTransferEvent:"branch",CafePosOrder:"branch",CafeHeldCart:"branch",
    CafeDrawer:"key",CafeClosing:"closing",CafePrintSettings:"key",CafeFloor:"key",CafeExpenseTags:"key",CafeOverhead:"month",CafeCustomer:"branch",CafeRewardChange:"branch",CafeFeedback:"branch",CafeOfferChange:"branch"
} as const;
export type ModelName=keyof typeof models;
export const names=Object.keys(models) as ModelName[];
export type Scope={businessId:string,outletId:string,owner:string,mode:"business"|"outlet"};
const hex=/^[0-9a-f]{24}$/;
export function checkScope(s:Scope){
    verify(s&&typeof s.businessId==="string"&&hex.test(s.businessId)&&typeof s.outletId==="string"&&hex.test(s.outletId)
        &&typeof s.owner==="string"&&s.owner.length>0&&(s.mode==="business"||s.mode==="outlet"));
}
export function compatible(s:Scope,user:Omit<Scope,"mode">){
    checkScope(s);
    verify(s.owner===user.owner&&s.businessId===user.businessId&&(s.mode==="business"||s.outletId===user.outletId),
        "Select the original business and outlet, using the original owner account.");
}
export function belongs(name:ModelName,d:Record<string,unknown>,s:Scope){
    const id=String(d._id),biz=s.businessId,all=s.mode==="business",o=s.outletId;
    const branch=(v:unknown)=>hex.test(String(v))&&(all||String(v)===o);
    const scoped=(k:string)=>k.startsWith(biz+"/")&&branch(k.slice(25));
    switch(models[name]){
        case "business":return id===biz&&d.ownerId===s.owner;
        case "rules":return id===biz;
        case "outlet":return String(d.businessId)===biz&&branch(id);
        case "shared":return String(d.businessId)===biz;
        case "branch":return String(d.businessId)===biz&&branch(d.outletId);
        case "transfer":return String(d.businessId)===biz&&(branch(d.source)||branch(d.target));
        case "key":return scoped(id);
        case "closing":return scoped(String(d.drawer));
        case "month":return scoped(id.slice(0,49))&&/^\/20\d\d-(0[1-9]|1[012])$/.test(id.slice(49));
    }
}
export function dbName(v:unknown){
    verify(typeof v==="string"&&/^pizza_restore_[0-9a-f]{24}$/.test(v),"Invalid recovery database name.");
    return v;
}
