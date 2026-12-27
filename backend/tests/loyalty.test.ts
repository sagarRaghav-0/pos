import {test} from "node:test";
import {strict as a} from "node:assert";
import {summary,profile,phone,checkOffer,link,istDay} from "../src/services/loyalty";
const sale={status:"HANDED_OFF",paymentStatus:"PAID",snapshot:{payable:31815,tax:1515,deliveryPaise:0}};
const birthday="12-27",day="2026-12-27";
const offer={discountMode:"Fixed",discount:1000,subtotal:9900};
test("mobile numbers normalize to one local identity",()=>{
    for(const x of ["09876543210","+91 98765-43210","919876543210","9876543210"])a.equal(phone(x),"9876543210");
    for(const x of [null,{},123,"1234567890","987654321","98765432100",""])a.throws(()=>phone(x));
});
test("new profile requires consent, name and a calendar day",()=>{
    const p={consent:true,name:" Pat ",phone:"9876543210",birthday:"02-29"};
    a.equal(profile(p).name,"Pat");
    for(const patch of [{name:"  "},{birthday:"02-30"},{birthday:"13-01"},{consent:false},{birthday:"2026-12-27"}])a.throws(()=>profile({...p,...patch}));
});
test("guest orders unchanged, invalid reward selectors rejected",()=>{
    a.equal(link(undefined),undefined);
    for(const x of [{id:{$ne:null},reward:"none"},{id:"a".repeat(24),reward:"cash"},null])a.throws(()=>link(x));
});
test("repeat visits count paid orders only",()=>{
    const stats=summary([sale,sale,{...sale,paymentStatus:"UNPAID"},{...sale,status:"CANCELLED"}],birthday,day);
    a.deepEqual(stats,{spent:63630,visits:2,points:6,repeat:true,birthdayOffer:true});
});
test("tax and delivery excluded, rounding per bill",()=>{
    const small={...sale,snapshot:{payable:15000,tax:500,deliveryPaise:4600}};
    a.equal(summary([small,small],"").points,0);
});
test("unpaid redemption reserves points and cancellation releases them",()=>{
    const paid=Array(4).fill(sale),held={...sale,paymentStatus:"UNPAID",reward:"points"};
    checkOffer("points",offer,summary(paid,""));
    const after=summary([...paid,held],"");
    a.equal(after.points,2);a.throws(()=>checkOffer("points",offer,after));
    a.equal(summary([...paid,{...held,status:"CANCELLED"}],"").points,12);
});
test("reversed earnings keep debt and cannot be redeemed twice",()=>{
    const stats=summary([{...sale,status:"CANCELLED"},{...sale,reward:"points"}],"");
    a.equal(stats.points,-7);a.throws(()=>checkOffer("points",offer,stats));
});
test("birthday once per IST year",()=>{
    const last={...sale,reward:"birthday",birthdayYear:"2026"};
    a.equal(istDay(new Date("2026-12-26T18:30:00Z")),day);
    checkOffer("birthday",offer,summary([],birthday,day));
    a.throws(()=>checkOffer("birthday",offer,summary([last],birthday,day)));
    a.throws(()=>checkOffer("birthday",offer,summary([],birthday,"2026-12-28")));
    checkOffer("birthday",offer,summary([last],birthday,"2027-12-27"));
});
test("reward discount amount and type enforced",()=>{
    const stats=summary([],birthday,day);
    for(const patch of [{discountMode:"Percent"},{discount:999},{discount:1001},{subtotal:1000}])a.throws(()=>checkOffer("birthday",{...offer,...patch},stats));
});
test("invalid paid amount blocked",()=>a.throws(()=>summary([{...sale,snapshot:{...sale.snapshot,payable:1}}],"")));
