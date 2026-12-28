import mongoose from "mongoose";
import {BSON} from "mongodb";
import {randomBytes} from "node:crypto";
import {fingerprint,belongs,checkScope,dbName,limit,models,names,seal,unseal,verify,type ModelName,type Scope} from "./archive";

type Client=ReturnType<typeof mongoose.connection.getClient>;
type Row=Record<string,unknown>&{_id:string|mongoose.Types.ObjectId};
type Manifest=Scope&{created:string,counts:Record<ModelName,number>,total:number,branches:string[]};
type Bundle={meta:Manifest,data:Buffer,offset:number};
const collection=(n:ModelName)=>mongoose.model(n).collection.name;
const pack=(d:Record<string,unknown>)=>Buffer.from(BSON.serialize(d));
const decode=(raw:Buffer)=>BSON.deserialize(raw,{promoteLongs:false}) as Row;
function filter(name:ModelName,s:Scope){
    const b=s.businessId,o=s.outletId,one=s.mode==="outlet";
    const values=(v:string)=>({$in:[v,new mongoose.Types.ObjectId(v)]});
    const businessId=values(b),prefix=b+"/"+(one?o:"[a-f0-9]{24}");
    switch(models[name]){
        case "business":return {_id:values(b),ownerId:s.owner};
        case "rules":return {_id:b};
        case "outlet":return {businessId,...(one?{_id:values(o)}:{})};
        case "shared":return {businessId};
        case "branch":return {businessId,...(one?{outletId:values(o)}:{})};
        case "transfer":return {businessId,...(one?{$or:[{source:o},{target:o}]}:{})};
        case "key":return {_id:new RegExp("^"+prefix+"$")};
        case "closing":return {drawer:new RegExp("^"+prefix+"$")};
        case "month":return {_id:new RegExp("^"+prefix+"/")};
    }
}
export async function capture(s:Scope,password:unknown){
    checkScope(s);
    const client=mongoose.connection.getClient(),db=client.db(mongoose.connection.name);

    const meta:Manifest={...s,created:new Date().toISOString(),counts:{} as Manifest["counts"],total:0,branches:[]};
    const chunks:Buffer[]=[];
    verify(Object.keys(mongoose.models).every(n=>names.includes(n as ModelName)||["BackupActivity","StaffLinkCode"].includes(n)),
        "A new model requires a backup format update.");
    const session=client.startSession({snapshot:true});
    let bytes=0;
    try{
        for(const name of names){
            meta.counts[name]=0;
            const query:Record<string,unknown>=filter(name,s);
            const cursor=db.collection(collection(name)).find(query,
                {session,batchSize:100,maxTimeMS:45000,promoteValues:false});
            for await(const d of cursor){
                verify(belongs(name,d,s),"Unexpected branch data. Backup stopped.");
                if(name==="Outlet")meta.branches.push(String(d._id));
                const raw=pack(d);
                bytes+=raw.length;meta.total++;meta.counts[name]++;
                verify(bytes<=limit&&meta.total<=500000,"Backup exceeds 256 MiB or 500,000 records. Use a smaller scope.");
                chunks.push(raw);
            }
        }
    }finally{await session.endSession()}
    verify(meta.counts.Business===1&&meta.branches.includes(s.outletId),"The owner or outlet changed. Reload.");
    const file=await seal(Buffer.concat([pack(meta),...chunks]),password);
    return {meta,file};
}
function frame(data:Buffer,start:number){
    verify(start+5<=data.length);
    const size=data.readInt32LE(start);
    verify(size>=5&&size<=16777216&&start+size<=data.length);
    return data.subarray(start,start+size);
}
function* records(bundle:Bundle){
    const {data,meta}=bundle;
    let pos=bundle.offset;
    for(const name of names){
        for(let i=0;i<meta.counts[name];i++){
            const raw=frame(data,pos);pos+=raw.length;
            yield {name,raw};
        }
    }
    verify(pos===data.length);
}
export async function inspect(file:Buffer,password:unknown){
    const data=await unseal(file,password),header=frame(data,0);
    const meta=BSON.deserialize(header) as Manifest;
    checkScope(meta);
    if(meta.counts && !Object.hasOwn(meta.counts,"CafeOfferChange"))meta.counts.CafeOfferChange=0;
    if(meta.counts && !Object.hasOwn(meta.counts,"CafeFeedback"))meta.counts.CafeFeedback=0;
    if(meta.counts && !Object.hasOwn(meta.counts,"CafeRewardChange"))meta.counts.CafeRewardChange=0;
    // Archives created before customer profiles have no customer records.
    if(meta.counts && !Object.hasOwn(meta.counts,"CafeCustomer"))meta.counts.CafeCustomer=0;
    verify(typeof meta.created==="string"&&Number.isFinite(Date.parse(meta.created))&&meta.counts&&
        Array.isArray(meta.branches)&&meta.branches.includes(meta.outletId)&&meta.counts.Business===1&&
        meta.counts.Outlet===meta.branches.length&&meta.total<=500000&&Object.keys(meta.counts).length===names.length);
    let total=0;
    for(const name of names){
        const n=meta.counts[name];verify(Number.isSafeInteger(n)&&n>=0);total+=n;
    }
    verify(total===meta.total);
    const bundle={data,meta,offset:header.length};
    const ids=new Set<string>(),branches=new Set(meta.branches);
    for(const {name,raw} of records(bundle)){
        const d=decode(raw),id=name+"/"+String(d._id);
        verify(d._id!=null&&belongs(name,d,meta)&&!ids.has(id),"Duplicate or out-of-scope record.");
        ids.add(id);
        if(name==="Outlet")verify(branches.delete(String(d._id)));
    }
    verify(!branches.size);
    return bundle;
}
// Never accept a database name from the upload or caller. The ready marker is written last.
export async function recover(client:Client,bundle:Bundle){
    const target=dbName("pizza_restore_"+randomBytes(12).toString("hex"));
    const db=client.db(target);
    verify(!(await db.listCollections({},{nameOnly:true}).toArray()).length,"Recovery name in use.");
    await db.createCollection("recovery_state");
    const marker=db.collection<{_id:string;status:string;created:Date;mode:string;businessId:string;total:number}>("recovery_state");
    await marker.insertOne({_id:"backup",status:"building",created:new Date(),mode:bundle.meta.mode,businessId:bundle.meta.businessId,total:bundle.meta.total});
    const expected=new Map<string,string>();
    let current:ModelName|undefined,bytes=0;
    let batch:Row[]=[];
    async function flush(){
        if(!batch.length||!current)return;
        const result=await db.collection<Row>(collection(current)).insertMany(batch,{ordered:true});
        verify(result.insertedCount===batch.length);
        batch=[];bytes=0;
    }
    for(const {name,raw} of records(bundle)){
        if(name!==current||batch.length>=250||bytes+raw.length>8*1024*1024)await flush();
        current=name;
        const row=BSON.deserialize(raw,{promoteValues:false}) as Row;
        expected.set(name+"/"+String(row._id),fingerprint(raw));
        batch.push(row);
        bytes+=raw.length;
    }
    await flush();
    for(const name of names){
        const c=db.collection(collection(name));
        verify(await c.countDocuments({})===bundle.meta.counts[name],"Recovery count mismatch.");
        for await(const doc of c.find({},{promoteValues:false,batchSize:100})){
            const key=name+"/"+String(doc._id);
            verify(expected.get(key)===fingerprint(pack(doc)),"Recovery record verification failed.");
            expected.delete(key);
        }
        for(const [spec,options] of mongoose.model(name).schema.indexes()){
            await c.createIndex(spec as Parameters<typeof c.createIndex>[0],options as Parameters<typeof c.createIndex>[1]);
        }
    }
    verify(expected.size===0,"Recovery incomplete.");
    const updated=await marker.updateOne({_id:"backup",status:"building"},{$set:{status:"ready"}});
    verify(updated.modifiedCount===1);
    return target;
}
