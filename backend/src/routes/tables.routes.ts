import {Router} from "express";
import mongoose,{type ClientSession} from "mongoose";
import {randomUUID} from "node:crypto";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Order} from "./saveOrder";
import {cashOpen,postCash,ShiftClosed} from "./register.routes";
import {Floor,floorKey,lockFloor,openTables} from "./tableLock";
import {board,layout,plan,defaultTables,tableKey,type Seating} from "../services/tables";
import {BillError} from "../services/quote";
export const tablesRoutes=Router({mergeParams:true});
tablesRoutes.use(requireBusinessAccess("OWNER","MANAGER","CASHIER"));
tablesRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||
        !["OWNER","MANAGER","CASHIER"].includes(a.role)){
        res.status(403).json({message:"Table access denied."});return;
    }
    next();
});
const manager=(a:BusinessAccess)=>a.role==="OWNER"||a.role==="MANAGER";
async function orders(a:BusinessAccess,session:ClientSession){
    return Order.find(openTables(a)).select("__v createdAt status snapshot.table snapshot.payable snapshot.lines.quantity snapshot.lines.name snapshot.lines.variant.name snapshot.lines.extras.name snapshot.lines.extras.portions")
        .sort({createdAt:1,_id:1}).session(session).lean<Seating[]>();
}
tablesRoutes.get("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const data=await mongoose.connection.transaction(async session=>{
            const floor=await Floor.findById(floorKey(a)).session(session).lean();
            const names=floor?.names??defaultTables;
            return {names,rev:floor?.rev??0,tables:board(names,await orders(a,session))};
        });
        res.json({...data,cashOpen:await cashOpen(a),manager:manager(a),outletId:a.outletId});
    }catch{res.status(500).json({message:"Unable to load tables."})}
});
tablesRoutes.post("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess,body=req.body??{};
    if(body.kind==="layout"&&!manager(a)){res.status(403).json({message:"Manager access required."});return}
    if(body.confirm!==true){res.status(400).json({message:"Review changes first."});return}
    const id=floorKey(a),group=randomUUID();
    async function apply(session:ClientSession){
        const floor=await lockFloor(id,session);
        const names=floor.names??defaultTables;
        const current=await orders(a,session);
        if(body.kind==="layout"){
            if(body.rev!==(floor.rev??0)-1)throw new BillError("Refresh before editing the layout.");
            const next=layout(body.names);
            if(current.some(o=>!next.some(n=>tableKey(n)===tableKey(o.snapshot.table))))
                throw new BillError("Include all occupied tables in the layout.");
            await Floor.updateOne({_id:id},{$set:{names:next}},{session});
            return true;
        }
        const p=plan(board(names,current),body);
        const at=new Date(),by=a.userId;
        if(p.kind==="merge"){
            for(const o of p.target.rows){
                const touched=await Order.updateOne({...openTables(a),_id:o._id,__v:o.__v??0},
                    {$inc:{__v:1,editNo:1}}).session(session);
                if(touched.modifiedCount!==1)throw new BillError("Destination changed. Review again.");
            }
        }
        for(const o of p.source.rows){
            const filter={...openTables(a),_id:o._id,__v:o.__v??0,"snapshot.table":o.snapshot.table};
            const change=p.kind==="settle"?
                {$set:{paymentStatus:"PAID",payment:{amount:o.snapshot.payable,method:p.method,received:o.snapshot.payable,
                    change:0,at,by,tableGroup:group}},$inc:{__v:1}}:
                {$set:{"snapshot.table":p.target.name},$inc:{__v:1,editNo:1},
                    $push:{tableMoves:{at,by,kind:p.kind,from:o.snapshot.table,to:p.target.name,group}}};
            const result=await Order.updateOne(filter,change).session(session);
            if(result.modifiedCount!==1)throw new BillError("Table changed. Refresh and review again.");
        }
        return true;
    }
    try{
        if(body.kind==="settle"&&body.method==="Cash"){
            if(!Number.isSafeInteger(body.amount)||body.amount<=0)throw new BillError("Check amount.");
            await postCash(a,"cash",body.amount,async session=>{
                if(!session)throw Error("Transaction required");
                return apply(session);
            });
        }else await mongoose.connection.transaction(apply);
        res.json({outletId:a.outletId,group});
    }catch(e){
        if(e instanceof ShiftClosed){res.status(409).json({code:"SHIFT_CLOSED",message:e.message});return}
        if(e instanceof BillError){res.status(409).json({message:e.message});return}
        res.status(500).json({message:"Save unconfirmed. Check order history before retrying."});
    }
});
