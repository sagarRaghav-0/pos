import {test} from "node:test";
import {strict as a} from "node:assert";
import {summary,checkOffer} from "../src/services/loyalty";
import {defaults,earned,parsePolicy,offerValue} from "../src/services/rewards";
const day="2026-12-27",birthday="12-27",at=new Date(day+"T18:29:59Z");
const sale={paymentStatus:"PAID",payment:{at},snapshot:{payable:22000,tax:1000,deliveryPaise:1000}};
const custom={...defaults,spend:5000,earn:3,days:1,off:2900,cost:7,cap:1500,minimum:20000};
const withPolicy={...sale,loyalty:custom};
test("new rate counts whole steps only",()=>{a.equal(earned(9999,custom),3);a.equal(earned(10000,custom),6);});
test("legacy points unaffected by new rates or expiry",()=>a.equal(summary([sale],birthday,"2027-12-27",custom).points,2));
test("order keeps original policy when current settings change",()=>a.equal(summary([withPolicy],birthday,day,defaults).points,12));
test("one day expires at IST midnight",()=>a.equal(summary([withPolicy],birthday,"2026-12-28").points,0));
test("next IST day payment starts new expiry",()=>a.equal(summary([{...withPolicy,payment:{at:new Date(day+"T18:30:00Z")}}],birthday,"2026-12-28").points,12));
test("reserve original cost from soonest expiry and preserve old points",()=>{
 const redeem={reward:"points",createdAt:at,loyalty:custom};
 a.equal(summary([sale,withPolicy,redeem],birthday,day).points,7);
 a.equal(summary([sale,withPolicy,redeem],birthday,"2026-12-28").points,2);
 a.equal(summary([sale,withPolicy,{...redeem,status:"CANCELLED"}],birthday,day).points,14);
});
test("order after expiry cannot use old points",()=>{
 const later={reward:"points",createdAt:new Date("2026-12-29"),loyalty:custom};
 a.equal(summary([withPolicy,later],birthday,"2026-12-30").points,-7);
});
test("points toggle independent from birthday",()=>{
 const policy={...custom,enabled:false};
 const stats=summary([withPolicy,{...sale,loyalty:policy}],birthday,day,policy);
 a.equal(stats.points,12);
 const bill={discountMode:"Fixed",subtotal:20000,discount:1000};
 checkOffer("birthday",bill,stats,policy);
 a.throws(()=>checkOffer("points",{...bill,discount:1500},stats,policy));
});
test("birthday toggle hides and blocks reward",()=>{
 const policy={...defaults,birthdays:false};
 a.equal(summary([],birthday,day,policy).birthdayOffer,false);
 a.throws(()=>checkOffer("birthday",{discountMode:"Fixed",subtotal:10000,discount:1000},summary([],birthday,day),policy));
});
test("minimum inclusive and cap applied to both offers",()=>{
 const stats=summary([withPolicy],birthday,day);
 const bill={discountMode:"Fixed",subtotal:20000,discount:1500};
 checkOffer("points",bill,stats,custom);
 a.throws(()=>checkOffer("points",{...bill,subtotal:19999},stats,custom));
 a.throws(()=>checkOffer("points",{...bill,discount:2900},stats,custom));
 a.equal(offerValue({...custom,birthdayOff:5000},"birthday"),1500);
});
test("malformed settings rejected without coercion",()=>{
 for(const bad of [{days:3651},{earn:0},{cost:1.5},{spend:0},{enabled:"true"},{birthdays:0},{minimum:-1},{cap:Infinity},{off:0},{extra:1}]){
    a.throws(()=>parsePolicy({...defaults,...bad}));
 }
 a.throws(()=>parsePolicy({}));a.deepEqual(parsePolicy(custom),custom);
});
