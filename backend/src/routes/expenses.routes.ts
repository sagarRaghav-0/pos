import {Router} from "express";
import mongoose,{Schema,type ClientSession} from "mongoose";
import {randomUUID} from "node:crypto";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Employee} from "../models/Employee";
import {Drawer,Archive} from "./register.routes";
import {Books} from "./payroll.routes";
import {today} from "../services/payroll";
import {range} from "../services/reports";
import {append,blank,category,defaults,ensure,exclusions,ExpenseError,labour,monthEnd,plan,registerRows,summarize,text,type Ledger} from "../services/expenses";
const Ledgers=mongoose.model("CafeOverhead",new Schema({
    _id:String,revision:Number,ledger:Schema.Types.Mixed
},{versionKey:false,minimize:false}));
const Tags=mongoose.model("CafeExpenseTags",new Schema({_id:String,names:[String]},{versionKey:false}));
export const expenseRoutes=Router({mergeParams:true});
expenseRoutes.use(requireBusinessAccess("OWNER"));
expenseRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.role!=="OWNER"||a.outletId!==String(req.params.outletId).toLowerCase()){
        res.status(403).json({message:"Owner access required."});return;
    }
    next();
});
const branch=(a:BusinessAccess)=>a.businessId+"/"+a.outletId;
async function load(a:BusinessAccess,m:string,session:ClientSession){
    const drawer=branch(a),_id=drawer+"/"+m;
    const span=range(m+"-01",monthEnd(m));
    const doc=await Ledgers.findById(_id).session(session).lean();
    const ledger:Ledger=doc?.ledger??blank();
    const active=await Drawer.findById(drawer).session(session).lean();
    const archives=await Archive.find({drawer,"shift.moves":{$elemMatch:{kind:"expense",at:{$gte:span.start,$lt:span.end}}}})
        .session(session).select("shift.opened shift.by shift.moves").lean();
    const shifts=archives.map(r=>r.shift);
    if(active?.active)shifts.push(active.active);
    return {_id,ledger,revision:doc?.revision??0,drawerRows:registerRows(shifts,m,ledger)};
}
expenseRoutes.get("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const asOf=today(Date.now());
        const month=req.query.month??asOf.slice(0,7);
        ensure(typeof month==="string","Choose a month.");
        const end=monthEnd(month);
        const result=await mongoose.connection.transaction(async session=>{
            const {ledger,revision,drawerRows}=await load(a,month,session);
            const tags=await Tags.findById(branch(a)).session(session).lean();
            const scope={businessId:a.businessId,outletId:a.outletId};
            const people=await Employee.find(scope).session(session).select("isActive createdAt").lean();
            const docs=await Books.find(scope).session(session).select("book.months."+month).lean();
            const payroll=labour(month,people.map(p=>({active:p.isActive,createdAt:p.createdAt,book:docs.find(d=>d._id===scope.businessId+":"+scope.outletId+":"+p._id)?.book})));
            return {month,asOf,end,revision,outletId:a.outletId,payroll,categories:[...new Set([...defaults,...(tags?.names??[])])],
                exclusions,...summarize(ledger,drawerRows,asOf)};
        });
        res.json(result);
    }catch(e){res.status(e instanceof ExpenseError?400:503).json({message:e instanceof ExpenseError?e.message:"Could not load expenses. Refresh to retry."})}
});
expenseRoutes.post("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const body=req.body??{};
        const {month,revision,action}=body;
        ensure(typeof month==="string"&&Number.isSafeInteger(revision),"Refresh this report.");
        monthEnd(month);
        const now=new Date(),at=now.toISOString(),id=randomUUID();
        const entries=action==="add"?plan(body,today(+now),id):[];
        ensure(!entries.length||entries[0].date.startsWith(month+"-"),"Select a date in the report month.");
        await mongoose.connection.transaction(async session=>{
            for(const item of entries.length?entries:[null]){
                const target: string = item?.date.slice(0, 7) ?? month;
                const current=await load(a,target,session);
                if(target===month)ensure(current.revision===revision,"Report changed. Refresh before saving.");
                const {ledger,drawerRows}=current;
                let ref="",previous="",tag="";
                if(item){
                    append(ledger,item,drawerRows);
                    ref=item.id;tag=item.category;
                }else if(action==="classify"){
                    const move=drawerRows.find(r=>r.id===body.id);
                    ensure(move,"Drawer entry missing. Refresh.");
                    tag=exclusions.includes(body.category)?body.category:category(body.category);
                    ref=move.id;previous=move.category;
                    ledger.classifications[ref]=tag;
                }else if(action==="void"){
                    const entry=ledger.entries.find(e=>e.id===body.id);
                    ensure(entry&&!entry.voidReason,"Already voided or unavailable.");
                    entry.voidReason=text(body.reason);
                    ref=entry.id;
                }else throw new ExpenseError("Unknown action.");
                if(tag&&!defaults.includes(tag)&&!exclusions.includes(tag)){
                    await Tags.updateOne({_id:branch(a)},{$addToSet:{names:tag}},{upsert:true,session});
                }
                ledger.history.push({id:ref,action,previous,at,by:a.userId});
                const write=await Ledgers.updateOne({_id:current._id,revision:current.revision},
                    {$set:{ledger},$inc:{revision:1}},{upsert:!current.revision,session});
                ensure(write.modifiedCount||write.upsertedCount,"Refresh to see the latest version.");
            }
        });
        res.json({success:true});
    }catch(e){
        res.status(e instanceof ExpenseError?409:500).json({message:e instanceof ExpenseError?e.message:"Save unconfirmed. Refresh before retrying."});
    }
});
