// Fictional training exercise only. No POS records or remote services.
export const sample=31815;
export type Stage="Ready"|"Pending"|"Failed"|"Paid"|"Partly refunded"|"Refunded";
type Result="Pending"|"Failed"|"Paid";
export type Exercise={
    stage:Stage;attempt:number;statement:Result;paid:number;returned:number;
    statementReturn:number;log:string[];message:string;revision:number
};
export function fresh():Exercise{
    return {stage:"Ready",attempt:0,statement:"Pending",paid:0,returned:0,
        statementReturn:0,log:[],message:"Start the practice payment to try an outcome.",revision:0};
}
export type Step={revision:number;kind:"start"|"check"|"reset"|"delay"|"sync"}|
    {revision:number;kind:"result";value:Result}|
    {revision:number;kind:"refund";amount:number};
export function parsePracticeAmount(value:string){
    if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(value))return 0;
    const [whole,part=""]=value.split(".");
    return Number(whole)*100+Number(part.padEnd(2,"0"));
}
export const formatPractice=(v:number)=>"₹"+(v/100).toFixed(2);
export function compare(x:Exercise){
    const record=x.paid-x.returned;
    const statement=(x.statement==="Paid"?sample:0)-x.statementReturn;
    return {record,statement,difference:statement-record,
        status:x.stage==="Ready"?"No activity":x.stage==="Pending"?"Check status":
            x.stage==="Failed"?"Failed · no collection":record===statement?"Matched":"Mismatch"};
}
export function practice(x:Exercise,e:Step):Exercise{
    const reject=(message:string)=>({...x,message});
    if(x.revision!==e.revision)return reject("Already handled. The totals have not changed.");
    const next=(patch:Partial<Exercise>,message:string):Exercise=>({...x,...patch,revision:x.revision+1,message,
        log:[message,...x.log].slice(0,40)});
    if(e.kind==="reset")return {...fresh(),revision:x.revision+1};
    if(e.kind==="start"&&(x.stage==="Ready"||x.stage==="Failed")){
        return next({attempt:x.attempt+1,stage:"Pending",statement:"Pending"},"Attempt "+(x.attempt+1)+" started. Select a test outcome.");
    }
    if(e.kind==="result"&&x.stage==="Pending"&&x.statement==="Pending"&&["Pending","Paid","Failed"].includes(e.value)){
        return next({statement:e.value},"Test response set to "+e.value+". Check status to update the practice bill.");
    }
    if(e.kind==="check"&&x.stage==="Pending"){
        if(x.statement==="Pending")return next({},"Still pending. Avoid starting another payment.");
        if(x.statement==="Failed")return next({stage:"Failed"},"Attempt failed. You can retry.");
        return next({stage:"Paid",paid:sample},"Practice payment verified once.");
    }
    if(e.kind==="result"&&e.value==="Paid"&&x.paid)return next({},"Duplicate success ignored. No additional collection.");
    if(e.kind==="refund"&&(x.stage==="Paid"||x.stage==="Partly refunded")){
        if(!Number.isSafeInteger(e.amount)||e.amount<=0||e.amount>x.paid-x.returned)
            return reject("Enter a positive amount within the remaining balance.");
        if(x.returned!==x.statementReturn)return reject("Sync the practice statement first.");
        const returned=x.returned+e.amount;
        return next({returned,statementReturn:returned,stage:returned===x.paid?"Refunded":"Partly refunded"},
            "Practice refund recorded · "+formatPractice(e.amount));
    }
    if(e.kind==="delay"&&x.returned&&x.statementReturn===x.returned)
        return next({statementReturn:0},"Refund missing from the test statement. Compare the two totals.");
    if(e.kind==="sync"&&x.returned!==x.statementReturn)
        return next({statementReturn:x.returned},"Test statement caught up. Check the balance.");
    return reject("This action is unavailable at the current stage.");
}
