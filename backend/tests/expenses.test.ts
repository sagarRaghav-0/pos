import {test} from "node:test";
import {strict as A} from "node:assert";
import {plan,category,registerRows,blank,append,summarize,exclusions,labour} from "../src/services/expenses";
import {action,summary} from "../src/services/register";
import {estimate,csvCell} from "../../frontend/components/dashboard/expenseSummary";
const input={category:"Rent",date:"2024-01-31",amount:"199.99",note:"Shop lease",months:3,source:"Card"};
const now="2024-03-31",rows=plan(input,now,"abc");
test("month end recurrence restores original day",()=>{
    A.deepEqual(rows.map(e=>e.date),["2024-01-31","2024-02-29","2024-03-31"]);
    A.deepEqual(rows.map(e=>e.source),["Card","Accrued","Accrued"]);
    A.equal(rows[0].amount,19999);
});
test("non leap year and year rollover",()=>A.equal(plan({...input,date:"2024-12-31"},"2025-03-01","z")[2].date,"2025-02-28"));
test("month range and currency validation",()=>{
    for(const amount of ["-1","0","0.001","1e9","NaN",0,{},null])A.throws(()=>plan({...input,amount},now,"x"));
    for(const months of [0,1.2,25,"2"])A.throws(()=>plan({...input,months},now,"x"));
    for(const date of ["2024-02-30","2024-04-01","2024-02-00","2024-13-01"])A.throws(()=>plan({...input,date},now,"x"));
});
test("drawer must use register",()=>A.throws(()=>plan({...input,source:"Drawer"},now,"x")));
for(const tag of ["Inventory","Ingredient purchase","Salaries","Payroll settlement","Wages","Non-operating","Stock","Unclassified","__proto__"])
    test("reserved expense category "+tag,()=>A.throws(()=>category(tag)));
test("custom category and case normalization",()=>{A.equal(category("  Vehicle   repairs "),"Vehicle repairs");A.equal(category("rent"),"Rent")});
test("repeated entry blocked even if casing changes",()=>{
    const l=blank();append(l,rows[0],[]);
    A.throws(()=>append(l,{...rows[0],note:"SHOP lease",id:"changed"},[]));
    l.entries[0]={...rows[0],voidReason:"mistake"};
    append(l,{...rows[0],id:"replacement"},[]);
    A.equal(summarize(l,[],now).total,19999);
});
test("scheduled costs excluded until due",()=>{
    const ledger={...blank(),entries:[rows[1]]};
    A.equal(summarize(ledger,[],"2024-02-28").upcoming,19999);
    A.equal(summarize(ledger,[],"2024-02-28").total,0);
    A.equal(summarize(ledger,[],"2024-02-29").total,19999);
});
const user={role:"OWNER",userId:"a"},at=new Date("2024-01-31T18:30:00Z");
const opened=action(user,null,{kind:"open",amount:30000,note:""},at);
const sh=action(user,opened,{kind:"expense",amount:19999,note:"Shop lease"},at);
test("drawer classifies once across closing with IST dates",()=>{
    const b=blank(),d=registerRows([sh],"2024-02",b);
    A.equal(registerRows([sh],"2024-01",b).length,0);A.equal(d[0].date,"2024-02-01");
    A.equal(summarize(b,d,now).pending,1);A.equal(summarize(b,d,now).total,0);
    b.classifications[d[0].id]="Rent";
    const closed=action(user,sh,{kind:"close",amount:10001,note:""},at);
    A.equal(summarize(b,registerRows([closed],"2024-02",b),now).total,19999);
    A.equal(summary(closed).expected,10001);
    A.throws(()=>append(b,{...rows[0],date:d[0].date},d));
});
test("cash drops never become expenses",()=>{
    const drop=action(user,opened,{kind:"drop",amount:123,note:"bank"},at);
    A.equal(registerRows([drop],"2024-02",blank()).length,0);
});
test("excluded drawer categories never reduce profit",()=>{
    for(const tag of exclusions){
        const l=blank();l.classifications[registerRows([sh],"2024-02",l)[0].id]=tag;
        A.equal(summarize(l,registerRows([sh],"2024-02",l),now).total,0);
    }
});
test("gross payroll counts overtime and unpaid leave before advance and deductions",()=>{
    const payroll=labour("2024-02",[{active:true,book:{months:{"2024-02":{days:{a:{kind:"Absent",ot:0},b:{kind:"Work",ot:30}},settings:{salary:2900000,rate:15000,advance:50000,deduction:10000,note:"test"}}},changes:[]}}]);
    A.equal(payroll.cost,2807500);A.equal(payroll.drafts,1);
});
const food={outletId:"b",from:"",to:"",paid:{orders:1,net:15000000,known:4500000,missing:0},prepared:{known:0,unknown:0,missing:0},waste:{known:0,unknown:0}};
const costs={total:2500000,pending:0,payroll:{cost:3000000,missing:0,count:1,drafts:0}};
test("example operating profit",()=>A.equal(estimate(costs,food),5000000));
test("waste and prepared cancellation counted once",()=>A.equal(estimate(costs,{...food,prepared:{...food.prepared,known:1000},waste:{known:999,unknown:0}}),4998001));
test("incomplete sources suppress estimates",()=>{
    A.equal(estimate({...costs,pending:1},food),null);
    A.equal(estimate({...costs,payroll:{...costs.payroll,missing:1}},food),null);
    A.equal(estimate(costs,{...food,paid:{...food.paid,missing:1}}),null);
    A.equal(estimate(costs,{...food,waste:{known:0,unknown:1}}),null);
    A.equal(estimate(costs,{...food,prepared:{...food.prepared,missing:1}}),null);
});
test("CSV escapes quotes and formula prefixes",()=>{A.equal(csvCell('A "B"'),'"A ""B"""');A.equal(csvCell(" +SUM(A2)"),'"\' +SUM(A2)"')});
import {costDetails} from "../src/services/foodCost";
import {blockers,knownBalance} from "../../frontend/components/dashboard/expenseSummary";
test("Hisar known costs show a subtotal only when the paid order cost is incomplete",()=>{
    const f={...food,paid:{orders:4,net:95400,known:32002,missing:1},waste:{known:2000,unknown:0},prepared:{known:5217,unknown:0,missing:0}};
    const c={...costs,total:0,payroll:{...costs.payroll,cost:0,count:0}};
    A.equal(knownBalance(c,f),56181);
    A.equal(estimate(c,f),null);
    A.equal(blockers(c,f).length,1);
    A.match(blockers(c,f)[0],/Paid orders/);
    A.equal(estimate(c,{...f,paid:{...f.paid,missing:0}}),56181);
});
test("missing additional ticket and cancelled ingredient identified separately",()=>{
    const ticket={orderId:"abc",lines:[{ingredientId:"m",name:"Cheese",amount:1,unit:"g",costPaise:0}]};
    const details=costDetails([{_id:"abc",rounds:[{id:"abc"},{id:"extra"}]}],[ticket],new Set(["cancel"]),[{orderId:"cancel",lines:[{...ticket.lines[0],costPaise:null}]}]);
    A.equal(details.length,2);
    A.match(details[0],/#ABC.*#EXTRA.*deduction/);
    A.match(details[1],/#CANCEL.*Cheese/);
});
test("all blockers reported without inventing causes",()=>{
    A.deepEqual(blockers(costs,food),[]);
    A.equal(blockers({...costs,pending:1,payroll:{...costs.payroll,missing:2}},{...food,waste:{unknown:1,known:0},prepared:{known:0,unknown:2,missing:1}}).length,5);
    A.equal(knownBalance(costs),null);
});

test("new staff do not block prior profit, using IST for the first month",()=>{
    const active={active:true,createdAt:new Date("2026-11-30T18:30:00Z")};
    A.equal(labour("2026-11",[active]).missing,0);
    A.equal(labour("2026-12",[active]).missing,1);
    A.equal(labour("2026-11",[{...active,createdAt:new Date(+active.createdAt-1)}]).missing,1);
    A.equal(labour("2026-11",[{active:true}]).missing,1);
});
test("backfilled attendance and salary settings take precedence over the profile date",()=>{
    const active={active:true,createdAt:new Date("2026-12-29T12:00:00Z")};
    const month="2026-11";
    const days={"2026-11-01":{kind:"Work" as const,ot:0}};
    A.equal(labour(month,[{...active,book:{changes:[],months:{[month]:{days}}}}]).missing,1);
    const settings={salary:500000,rate:0,advance:0,deduction:0,note:"test"};
    A.equal(labour(month,[{...active,book:{changes:[],months:{[month]:{days,settings}}}}]).cost,500000);
});
