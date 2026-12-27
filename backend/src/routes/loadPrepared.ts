import {Order} from "./saveOrder";
import {preparedIds} from "../services/preparedCancellations";

export async function loadPrepared(scope:{businessId:string;outletId:string},span:{start:Date;end:Date}){
    const rows=await Order.find({...scope,status:"CANCELLED",kitchenHistory:{$elemMatch:{
        status:"PREPARING",at:{$gte:span.start,$lt:span.end}
    }}}).select("kitchenHistory.ticketId kitchenHistory.status kitchenHistory.at").maxTimeMS(15000).limit(5001).lean();
    if(rows.length>5000)throw Error("Narrow the dates");
    return preparedIds(rows as unknown as Parameters<typeof preparedIds>[0],span);
}
