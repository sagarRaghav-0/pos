import {boardRows} from "../services/rounds";
import { advanceTicket } from "./deductions.routes";
import { StockConflict } from "../services/deductions";
import { Router } from "express";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { Order } from "./saveOrder";
import { active, advance, stages } from "../services/kitchen";

export const kitchenRoutes = Router({mergeParams:true});
kitchenRoutes.use(requireBusinessAccess("OWNER","MANAGER","KITCHEN","CASHIER"));
kitchenRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const access:BusinessAccess | undefined = res.locals.businessAccess;
    if(!access?.userId || !access.businessId || access.outletId !== String(req.params.outletId).toLowerCase()){
        res.status(403).json({success:false,message:"Outlet access denied."});
        return;
    }
    next();
});

kitchenRoutes.get("/",async (_req,res)=>{
    const {businessId,outletId,role}:BusinessAccess = res.locals.businessAccess;
    try {
        const rows = await Order.find({businessId,outletId,status:{$in:[...stages]}})
            .select("_id rounds editNo status createdAt snapshot.mode snapshot.table snapshot.lines.name snapshot.lines.quantity snapshot.lines.variant.name snapshot.lines.extras.name snapshot.lines.extras.portions")
            .sort({createdAt:1,_id:1}).lean();
        const tickets = rows.flatMap(row=>boardRows(row,row.editNo??0))
            .sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
        res.json({success:true,outletId,canUpdate:role!=="CASHIER",tickets});
    } catch {
        res.status(500).json({success:false,message:"Could not load kitchen tickets."});
    }
});
kitchenRoutes.patch("/:id",async(req,res)=>{
    const {businessId,outletId,role,userId}:BusinessAccess = res.locals.businessAccess;
    if(role==="CASHIER"){
        res.status(403).json({success:false,message:"Cashiers have read-only kitchen access."});return;
    }
    const id=req.params.id;
    const orderId=req.body?.orderId??id;
    const editNo=req.body?.editNo??0;
    const from:unknown=req.body?.from;
    if(typeof id!=="string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
        typeof orderId!=="string"||!/^[a-f0-9-]{36}$/.test(orderId)||!active(from) || !Number.isSafeInteger(editNo)||editNo<0||Object.keys(req.body).some(k=>k!=="from"&&k!=="editNo"&&k!=="orderId")){
        res.status(400).json({success:false,message:"Invalid ticket or kitchen stage."});return;
    }
    try {
        const status=advance(from);
        await advanceTicket(res.locals.businessAccess,orderId,id,from,editNo);
        res.json({success:true,outletId,id,status});
    } catch(e) {
        if(e instanceof StockConflict){
            res.status(409).json({success:false,message:e.message});return;
        }
        res.status(500).json({success:false,message:"Change unconfirmed. Check the refreshed ticket before retrying."});
    }
});
