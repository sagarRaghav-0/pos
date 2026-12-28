export class DeliveryError extends Error {}
type Driver={id:string;name:string};
type Stage="Assigned"|"Out for delivery"|"Delivered"|"Failed";
type Event=Driver & {stage:Stage;note:string;by:string;at:Date};
export type Dispatch=Event & {version:number;history:Event[]};
export function advanceDelivery(status:string,previous:Dispatch|undefined,action:unknown,reason:unknown,by:string,driver?:Driver):Dispatch{
    if(!["PLACED","PREPARING","READY","HANDED_OFF"].includes(status)||previous?.stage==="Delivered")
        throw new DeliveryError("This order is closed.");
    if(typeof reason!=="string"||reason.length>240)throw new DeliveryError("Use a note of up to 240 characters.");
    const note=reason.trim();
    let stage:Stage;
    const current=previous?.stage;
    if(action==="assign"&&(!current||current==="Failed"||current==="Assigned")){
        if(!driver?.name||!driver.id)throw new DeliveryError("Choose active outlet staff.");
        if(current==="Assigned"&&previous?.id===driver.id)throw new DeliveryError("Already assigned.");
        stage="Assigned";
    }else if(action==="send"&&current==="Assigned"){
        if(status!=="HANDED_OFF")throw new DeliveryError("Complete kitchen handoff first.");
        if(!driver||driver.id!==previous?.id)throw new DeliveryError("Reassign to active staff.");
        stage="Out for delivery";
    }else if(status==="HANDED_OFF"&&current==="Out for delivery"&&(action==="complete"||action==="fail")){
        if(action==="fail"&&!note)throw new DeliveryError("Enter the failure reason.");
        stage=action==="complete"?"Delivered":"Failed";
    }else throw new DeliveryError("Invalid delivery step. Refresh the board.");
    const person=stage==="Assigned"?driver:previous;
    if(!person)throw new DeliveryError("Missing employee.");
    const event={id:person.id,name:person.name,stage,note,by,at:new Date()};
    return {...event,version:(previous?.version??0)+1,history:[...(previous?.history??[]),event]};
}
