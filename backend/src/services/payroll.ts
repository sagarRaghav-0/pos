export type Day={kind:"Work"|"Paid leave"|"Unpaid leave"|"Absent"|"Day off"|"Outside employment",start?:string,end?:string,ot:number,reason?:string};
type Settings={salary:number,rate:number,advance:number,deduction:number,note:string};
type Month={days:Record<string,Day>,settings?:Settings,closed?:{at:string,name:string}};
export type Book={months:Record<string,Month>,changes:{at:string,actor:string,subject:string,prior:unknown}[]};
export type Person={id:string,name:string,active:boolean,uid:string};
export type Actor={role:string,userId:string};
export class PayrollError extends Error{}
function check(ok:unknown,message:string):asserts ok{if(!ok)throw new PayrollError(message)}
export function today(now:number){return new Date(now+19800000).toISOString().slice(0,10)}
export function monthKey(v:unknown){
    check(typeof v==="string"&&/^20\d\d-(0[1-9]|1[012])$/.test(v),"Choose a valid month.");
    return v;
}
function validDay(v:unknown,month:string,now:number){
    check(typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v)&&v.startsWith(month+"-")&&v<=today(now)&&
        Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,"Choose a valid date up to today.");
    return v;
}
function money(v:unknown){
    check(typeof v==="string"&&/^\d{1,7}(\.\d{1,2})?$/.test(v),"Use nonnegative rupee amounts with up to two decimals.");
    const [whole,fraction=""]=v.split(".");
    return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
function note(v:unknown){
    check(typeof v==="string"&&v.trim().length<=160,"Keep the note within 160 characters.");
    return v.trim();
}
function minutes(d:Day){
    return d.start&&d.end?Math.floor((Date.parse(d.end)-Date.parse(d.start))/60000):0;
}
export function totals(month:string,row:Month){
    const count=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
    const days=Object.values(row.days);
    const unpaid=days.filter(d=>["Absent","Unpaid leave","Outside employment"].includes(d.kind)).length;
    const worked=days.reduce((n,d)=>n+minutes(d),0);
    const ot=days.reduce((n,d)=>n+d.ot,0);
    const summary={count,unmarked:count-days.length,worked,ot,unpaid,present:days.filter(d=>d.end).length,
        leave:days.filter(d=>d.kind.endsWith("leave")).length,open:days.some(d=>d.start&&!d.end)};
    const s=row.settings;
    if(!s)return {...summary,pay:null};
    const loss=Math.round(s.salary*unpaid/count),extra=Math.round(s.rate*ot/60);
    return {...summary,pay:{...s,loss,extra,net:s.salary-loss+extra-s.advance-s.deduction}};
}
function allDays(b:Book){return Object.values(b.months).flatMap(m=>Object.entries(m.days))}
export function visible(person:Person,a:Actor){
    return a.role==="OWNER"||a.role==="MANAGER"||(person.active&&person.uid===a.userId);
}
export function report(b:Book,p:Person,a:Actor,m:string){
    check(visible(p,a),"Access denied.");
    const row=b.months[monthKey(m)]??{days:{}};
    const {pay,...summary}=totals(m,row);
    const openDay=allDays(b).find(([,d])=>d.start&&!d.end)?.[0];
    return {id:p.id,name:p.name,active:p.active,openDay,days:row.days,summary,
        ...(a.role==="OWNER"?{pay,closed:row.closed}:{})};
}
export function applyChange(original:Book,p:Person,a:Actor,input:Record<string,unknown>,now:number){
    check(visible(p,a),"Access denied.");
    const b=structuredClone(original);
    const month=monthKey(input.month);
    check(month<=today(now).slice(0,7),"Select the current or a previous month.");
    const row:Month=b.months[month]??={days:{}};
    check(!row.closed,"This payroll is locked.");
    const at=new Date(now).toISOString();
    const owner=a.role==="OWNER";
    const action=input.action;
    function log(subject:string,prior:unknown){
        b.changes.push({at,actor:a.userId,subject,prior});
    }
    if(action==="settings"||action==="close"){
        check(owner,"Only the owner can manage pay.");
        if(action==="settings"){
            const s={salary:money(input.salary),rate:money(input.rate),advance:money(input.advance),deduction:money(input.deduction),note:note(input.note)};
            check(s.salary>0,"Enter a positive monthly salary.");
            check(!(s.advance||s.deduction)||s.note,"Describe advances and deductions.");
            log(month+" settings",row.settings);
            row.settings=s;
        }else{
            const t=totals(month,row);
            check(month<today(now).slice(0,7),"Lock payroll after the month ends.");
            check(!t.open&&!t.unmarked,"Complete attendance for every calendar day first.");
            check(t.pay&&t.pay.net>=0&&(!t.ot||t.pay.rate>0),"Check salary, overtime rate and deductions first.");
            log(month+" closed",null);
            row.closed={at,name:p.name};
        }
        return b;
    }
    const date=validDay(input.date,month,now),prior=row.days[date];
    const open=allDays(b).find(([,d])=>d.start&&!d.end);
    if(action==="overtime"){
        check(owner&&prior?.end,"Choose a completed shift as owner.");
        const ot=input.ot;
        check(typeof ot==="number"&&Number.isInteger(ot)&&ot>=0&&ot<=minutes(prior),"Approved minutes must be within the worked shift.");
        row.days[date]={...prior,ot};
    }else if(action==="in"){
        check(p.active&&date===today(now)&&!open&&!prior,"Already recorded, inactive or wrong date. Refresh attendance.");
        row.days[date]={kind:"Work",start:at,ot:0};
    }else if(action==="out"){
        check(open?.[0]===date&&prior?.start&&!prior.end,"No matching open shift. Refresh attendance.");
        check(now>=Date.parse(prior.start)&&now-Date.parse(prior.start)<=86400000,"Ask the owner to correct the shift times.");
        row.days[date]={...prior,end:at};
    }else{
        check(owner&&action==="correct","Only the owner can correct attendance.");
        const reason=note(input.reason);
        check(reason,"Enter a reason for this attendance record.");
        const kind=input.kind;
        if(kind==="Clear"){check(prior,"There is no record to clear.");delete row.days[date];log(date+" cleared: "+reason,prior);return b;}
        else if(kind==="Work"){
            const start=input.start,end=input.end;
            check(typeof start==="string"&&typeof end==="string"&&[start,end].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)),"Enter valid start and end times.");
            const first=Date.parse(date+"T"+start+":00+05:30");
            const last=Date.parse(date+"T"+end+":00+05:30")+(end<start?86400000:0);
            check(last>first&&last<=now,"Check times. An earlier finish means the following day.");
            row.days[date]={kind,start:new Date(first).toISOString(),end:new Date(last).toISOString(),ot:0,reason};
        }else{
            check(kind==="Paid leave"||kind==="Unpaid leave"||kind==="Absent"||kind==="Day off"||kind==="Outside employment","Choose an attendance status.");
            row.days[date]={kind,ot:0,reason};
        }
    }
    const day=row.days[date];
    if(day?.start){
        for(const [key,d] of allDays(b)){
            if(key!==date&&d.start)check((day.end&&day.end<=d.start)||(d.end&&d.end<=day.start),"Work times overlap another shift.");
        }
    }
    log(date+" "+String(action),prior);
    return b;
}
