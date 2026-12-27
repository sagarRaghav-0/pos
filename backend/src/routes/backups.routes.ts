import {Router,raw,type Response} from "express";
import mongoose,{Schema} from "mongoose";
import {randomUUID} from "node:crypto";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {capture,inspect,recover} from "../services/backup";
import {ArchiveError,compatible,fingerprint,limit,verify} from "../services/archive";

const Log=mongoose.model("BackupActivity",new Schema({
    businessId:String,outletId:String,owner:String,at:Date,event:String,digest:String,
    total:Number,mode:String,target:String,token:String,until:Date,used:Boolean
},{versionKey:false}).index({businessId:1,outletId:1,at:-1}));
const actor=(a:BusinessAccess)=>({businessId:a.businessId,outletId:a.outletId,owner:a.userId});
const running=new Set<string>();
export const backupRoutes=Router({mergeParams:true});
backupRoutes.use(requireBusinessAccess("OWNER"));
backupRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||a.role!=="OWNER"||!a.businessId||String(req.params.outletId).toLowerCase()!==a.outletId){
        res.status(403).json({message:"Only the owner can manage backups."});return;
    }
    if(req.method==="POST"){
        if(running.has(a.businessId)){res.status(409).json({message:"A backup operation is already running."});return}
        running.add(a.businessId);
        const done=()=>{running.delete(a.businessId)};
        res.once("close",done);
    }
    next();
});
backupRoutes.get("/",async(_req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const events=await Log.find({businessId:a.businessId,owner:a.userId,$or:[{outletId:a.outletId},{mode:"business"}]})
            .select("at event total mode target -_id").sort({at:-1}).limit(30).lean();
        res.json({events});
    }catch{res.status(503).json({message:"History unavailable."})}
});
async function failed(res:Response,a:BusinessAccess,event:string,e:unknown){
    await Log.create({...actor(a),at:new Date(),event:event+" failed"}).catch(()=>undefined);
    res.status(e instanceof ArchiveError?400:503).json({message:e instanceof ArchiveError?e.message:
        "Operation could not be verified. Check the database connection, available space and permissions. Live data was not replaced."});
}
backupRoutes.post("/export",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const {mode,password}=req.body??{};
        verify(mode==="business"||mode==="outlet");
        verify(typeof password==="string"&&password.trim().length>=12&&Buffer.byteLength(password)<=256,"Choose a longer passphrase.");
        const {file,meta}=await capture({...actor(a),mode},password);
        await Log.create({...actor(a),at:new Date(),event:"Backup generated",mode,total:meta.total,digest:fingerprint(file)});
        res.set("Content-Type","application/octet-stream").send(file);
    }catch(e){await failed(res,a,"Export",e)}
});
backupRoutes.post(["/preview","/restore"],raw({type:"application/octet-stream",limit:limit+4096,inflate:false}),async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const restoring=req.path==="/restore";
    try{
        const bytes=req.body;
        verify(Buffer.isBuffer(bytes)&&bytes.length>4);
        const n=bytes.readUInt32BE(0);
        verify(n>0&&n<4000&&bytes.length>4+n);
        const header=JSON.parse(bytes.subarray(4,4+n).toString("utf8"));
        const file=bytes.subarray(4+n),digest=fingerprint(file);
        const scope=actor(a);
        verify(await Log.exists({businessId:a.businessId,owner:a.userId,event:"Backup generated",digest}),
            "Unknown or changed file. Use an original backup from this business. For database loss use the recovery command.");
        const bundle=await inspect(file,header.password);
        compatible(bundle.meta,scope);
        const {mode,total,branches,created,counts}=bundle.meta;
        const base={...scope,mode,total,digest};
        if(!restoring){
            const token=randomUUID(),until=new Date(Date.now()+600000);
            await Log.create({...base,at:new Date(),event:"Preview verified",token,until,used:false});
            res.json({token,until,created,counts,total,mode,branches:branches.length});return;
        }
        verify(header.confirm==="RESTORE COPY"&&typeof header.token==="string","Confirm the preview first.");
        const claim=await Log.updateOne({...base,event:"Preview verified",token:header.token,used:false,until:{$gt:new Date()}},{$set:{used:true}});
        verify(claim.modifiedCount===1,"Preview expired or already used. Preview again.");
        const target=await recover(mongoose.connection.getClient(),bundle);
        await Log.create({...base,at:new Date(),event:"Recovery copy ready",target});
        res.json({target});
    }catch(e){await failed(res,a,restoring?"Recovery":"Preview",e)}
});
