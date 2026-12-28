import "dotenv/config";
// Offline self-check. Connects to no server and writes no database records.
import {strict as A} from "node:assert";
import mongoose from "mongoose";
import {BSON} from "mongodb";
import "../src/routes/pos.routes";
import "../src/routes/onboarding";
import {names,seal} from "../src/services/archive";
import {inspect} from "../src/services/backup";
async function check(){
    const b=new mongoose.Types.ObjectId(),o=new mongoose.Types.ObjectId(),date=new Date();
    const docs:Record<string,object[]>={
        Business:[{_id:b,ownerId:"owner"}],Outlet:[{_id:o,businessId:b}],
        CafePosOrder:[{_id:"order",businessId:String(b),outletId:String(o),createdAt:date,amount:31415}]
    };
    const counts:Record<string,number>={};
    const parts:Buffer[]=[];
    for(const name of names){
        A.ok(mongoose.model(name).collection.name);
        counts[name]=docs[name]?.length||0;
        for(const row of docs[name]??[])parts.push(Buffer.from(BSON.serialize(row)));
    }
    const meta={owner:"owner",businessId:String(b),outletId:String(o),mode:"business",created:date.toISOString(),counts,total:3,branches:[String(o)]};
    const file=await seal(Buffer.concat([BSON.serialize(meta),...parts]),"offline example password");
    const decoded=await inspect(file,"offline example password");
    A.deepEqual(decoded.meta,meta);
    const legacyCounts={...counts};
    delete legacyCounts.CafeCustomer;delete legacyCounts.CafeRewardChange;delete legacyCounts.CafeFeedback;delete legacyCounts.CafeOfferChange;
    const legacy=await seal(Buffer.concat([BSON.serialize({...meta,counts:legacyCounts}),...parts]),"offline example password");
    A.deepEqual((await inspect(legacy,"offline example password")).meta,meta);
    console.log("Local MongoDB driver and backup model check passed.");
}
check().catch(e=>{console.error(e);process.exitCode=1});
