import {test} from "node:test";
import {strict as A} from "node:assert";
import {applyChange,report,totals,today,monthKey,type Book} from "../src/services/payroll";
const empty:Book={months:{},changes:[]};
const p={id:"e1",name:"Raj",active:true,uid:"staff"};
const owner={role:"OWNER",userId:"boss"},manager={role:"MANAGER",userId:"mgr"},staff={role:"KITCHEN",userId:"staff"};
const month="2024-02",date="2024-02-29",now=Date.parse("2024-02-29T23:00:00+05:30"),later=now+7200000;
const edit=(b:Book,action:string,more:Record<string,unknown>={},a=owner,t=now)=>applyChange(b,p,a,{action,month,date,...more},t);
const settings={salary:"29000",rate:"150.50",advance:"500",deduction:"25.20",note:"Advance and meals"};
const started=edit(empty,"in",{},staff),ended=edit(started,"out",{},staff,later);
const approved=edit(ended,"overtime",{ot:60});
const paid=edit(approved,"settings",settings);
const mark=(b:Book,day:number,kind:string)=>edit(b,"correct",{date:month+"-"+String(day).padStart(2,"0"),kind,reason:"roster"});
test("IST date rollover",()=>{A.equal(today(now),date);A.equal(today(later),"2024-03-01")});
test("calendar length leap month and ordinary months",()=>{
    for(const [key,n] of [["2024-02",29],["2025-02",28],["2025-04",30],["2025-01",31]] as const)A.equal(totals(key,{days:{}}).count,n);
});
for(const bad of ["2025-13","__proto__",null,["2025-01"]])test("invalid month "+bad,()=>A.throws(()=>monthKey(bad)));
test("cashier cannot punch another account",()=>A.throws(()=>edit(empty,"in",{},{role:"CASHIER",userId:"x"})));
test("inactive employees cannot punch",()=>A.throws(()=>applyChange(empty,{...p,active:false},owner,{action:"in",month,date},now)));
test("self checkout across month belongs to start date",()=>A.equal(totals(month,ended.months[month]).worked,120));
test("double check-in and checkout blocked",()=>{A.throws(()=>edit(started,"in"));A.throws(()=>edit(ended,"out"))});
test("open shift blocks new month check-in",()=>A.throws(()=>edit(started,"in",{month:"2024-03",date:"2024-03-01"},staff,later)));
test("manager check-in allowed",()=>A.ok(edit(empty,"in",{},manager).months[month].days[date].start));
test("pay and notes withheld from staff and manager",()=>{
    for(const actor of [manager,staff]){
        const data=report(paid,p,actor,month);
        A.ok(!("pay" in data));A.ok(!JSON.stringify(data).includes(settings.note));
        for(const action of ["close","settings","correct","overtime"])A.throws(()=>edit(paid,action,settings,actor));
    }
});
test("overnight times cannot overlap the next day",()=>A.throws(()=>edit(ended,"correct",{month:"2024-03",date:"2024-03-01",kind:"Work",start:"00:10",end:"00:30",reason:"Roster"},owner,later)));
test("impossible dates and future work",()=>{
    A.throws(()=>edit(empty,"correct",{date:"2024-02-30",kind:"Day off",reason:"r"},owner,later));
    A.throws(()=>edit(empty,"correct",{kind:"Work",start:"22:30",end:"02:00",reason:"r"}));
});
test("correcting a shift clears approved minutes and preserves prior version",()=>{
    const b=edit(approved,"correct",{kind:"Work",start:"06:00",end:"15:30",reason:"Missed punch"});
    A.equal(b.months[month].days[date].ot,0);A.equal(approved.months[month].days[date].ot,60);A.equal(b.changes.length,4);
});
test("overtime capped to completed shift",()=>{for(const ot of [-1,121,1.5,"1"])A.throws(()=>edit(ended,"overtime",{ot}));A.throws(()=>edit(started,"overtime",{ot:1}))});
test("amounts must be decimal rupees with a reason for adjustments",()=>{
    for(const salary of ["0","0.0001","-2","1e6","NaN",null,12])A.throws(()=>edit(empty,"settings",{...settings,salary}));
    A.throws(()=>edit(empty,"settings",{...settings,note:" "}));
});
test("monthly advance and deduction replace totals",()=>A.equal(report(edit(paid,"settings",settings),p,owner,month).pay?.net,2862530));
test("paid and unpaid day treatment",()=>{
    let b=paid;
    for(const [i,k] of ["Paid leave","Day off","Absent","Unpaid leave","Outside employment"].entries())b=mark(b,i+1,k);
    const t=totals(month,b.months[month]);
    A.equal(t.unpaid,3);A.equal(t.leave,2);A.equal(t.pay?.net,2562530);
});
test("partial month cannot close",()=>A.throws(()=>edit(paid,"close",{},owner,later)));
test("lock completed months and prevent later mutations",()=>{
    let b=paid;
    for(let i=1;i<29;i++)b=mark(b,i,"Day off");
    A.throws(()=>edit(b,"close"));
    const locked=edit(b,"close",{},owner,later);
    A.equal(locked.months[month].closed?.name,p.name);
    A.throws(()=>edit(locked,"settings",settings));
    A.throws(()=>mark(locked,2,"Absent"));
});
test("hourly rate rounds once to paise",()=>{
    const b=edit(edit(ended,"overtime",{ot:1}),"settings",{...settings,rate:"100"});
    A.equal(totals(month,b.months[month]).pay?.extra,167);
});
