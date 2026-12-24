import {quantity} from "./stock";

export class AdjustmentError extends Error {}
type Balance={balance:number;unit:string;valuePaise?:number|null};
export function adjust(stock:Balance,kind:string,input:unknown,note:unknown){
    if(!["Expired","Spoiled","Damaged","Other waste","Physical count"].includes(kind))
        throw new AdjustmentError("Choose an adjustment type.");
    if(typeof note!=="string"||note.trim().length>240||note.replace(/\s/g,"").length<3)
        throw new AdjustmentError("Give a reason of 3 to 240 characters.");
    const {balance:before,unit,valuePaise:v}=stock;
    const amount=quantity(input,unit);
    if(amount===null)throw new AdjustmentError("Use whole pieces or up to three decimals for g and ml.");
    if(!Number.isSafeInteger(before)||before<0||(unit==="pcs"&&before%1000)||
        (v!=null&&(!Number.isSafeInteger(v)||v<0||(!before&&v>0))))throw new AdjustmentError("Invalid current stock or value.");
    const after=kind==="Physical count"?amount:before-amount;
    if(after<0)throw new AdjustmentError("Waste exceeds available stock.");
    if(after===before)throw new AdjustmentError("Quantity must change.");
    const delta=after-before;
    // Allocate the value of the change once, rounded to the nearest paisa.
    const changePaise=v==null||!before?null:Math.sign(delta)*Number(
        (BigInt(v)*BigInt(Math.abs(delta))+BigInt(Math.floor(before/2)))/BigInt(before));
    const remainingPaise=changePaise===null||v==null?null:v+changePaise;
    if(remainingPaise!==null&&!Number.isSafeInteger(remainingPaise))throw new AdjustmentError("Value too large.");
    return {kind,reason:note.trim(),unit,before,after,delta,changePaise,remainingPaise,previousPaise:v??null};
}
