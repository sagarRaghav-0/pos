import {test} from "node:test";
import {strict as A} from "node:assert";
import {belongs,checkScope,compatible,dbName,seal,unseal,fingerprint,names} from "../src/services/archive";
const owner="user_demo",businessId="a".repeat(24),outletId="b".repeat(24),other="c".repeat(24);
const outlet={businessId,outletId,owner,mode:"outlet" as const};
const business={...outlet,mode:"business" as const};
const pass="example passphrase for tests",sample=Buffer.from("Private sales and payroll records");
test("protected archive roundtrip",async()=>{
 const file=await seal(sample,pass);
 A.ok(!file.includes(sample));A.deepEqual(await unseal(file,pass),sample);
 A.notEqual(fingerprint(file),fingerprint(await seal(sample,pass)));
});
test("incorrect password is rejected",async()=>A.rejects(unseal(await seal(sample,pass),pass+"wrong")));
test("short and missing passphrases",async()=>{
 for(const value of ["short"," ".repeat(30),null,"a".repeat(257)])await A.rejects(seal(sample,value));
});
test("damaged and truncated archive",async()=>{
 const file=await seal(sample,pass);
 for(const i of [0,10,30,40,file.length-1]){
    const copy=Buffer.from(file);copy[i]^=1;
    await A.rejects(unseal(copy,pass));
 }
 await A.rejects(unseal(file.subarray(1),pass));
});
test("scope checks owner business and branch",()=>{
 compatible(outlet,outlet);compatible(business,{...outlet,outletId:other});
 for(const bad of [{owner:"x"},{businessId:other},{outletId:other}])A.throws(()=>compatible(outlet,{...outlet,...bad}));
 A.throws(()=>checkScope({...outlet,businessId:"*"}));
});
test("authentication secrets are not archived",()=>{
 A.equal(names.length,32);A.ok(!names.some(n=>String(n)==="StaffLinkCode"));
});
test("owner identity required for business record",()=>{
 A.ok(belongs("Business",{_id:businessId,ownerId:owner},business));
 A.ok(!belongs("Business",{_id:businessId,ownerId:"other"},business));
});
for(const name of ["Employee","CafeAttendance","StaffChange","CafePosOrder","CafeOutletStock","CafePurchase","CafeKitchenMovement","CafeHeldCart"] as const){
 test(name+" outlet and business isolation",()=>{
 A.ok(belongs(name,{businessId,outletId},outlet));A.ok(!belongs(name,{businessId,outletId:other},outlet));
 A.ok(belongs(name,{businessId,outletId:other},business));A.ok(!belongs(name,{businessId:other,outletId},business));
 });
}
test("drawer, floor, expenses and printing IDs",()=>{
 const k=businessId+"/"+outletId,wrong=businessId+"/"+other;
 for(const name of ["CafeDrawer","CafePrintSettings","CafeExpenseTags","CafeFloor"] as const){
    A.ok(belongs(name,{_id:k},outlet));A.ok(!belongs(name,{_id:wrong},outlet));
 }
 A.ok(belongs("CafeClosing",{drawer:k},outlet));A.ok(!belongs("CafeClosing",{drawer:wrong},outlet));
 A.ok(belongs("CafeOverhead",{_id:k+"/2026-12"},outlet));A.ok(!belongs("CafeOverhead",{_id:wrong+"/2026-12"},outlet));
});
test("only related transfers",()=>{
 A.ok(belongs("CafeTransfer",{businessId,source:other,target:outletId},outlet));
 A.ok(!belongs("CafeTransfer",{businessId,source:other,target:other},outlet));
});
test("shared menu and rules stay inside the business",()=>{
 A.ok(belongs("Product",{businessId},outlet));A.ok(!belongs("Product",{businessId:other},outlet));
 A.ok(belongs("BusinessBillingRules",{_id:businessId},business));A.ok(!belongs("BusinessBillingRules",{_id:other},business));
});
test("live and reserved names excluded",()=>{
 for(const name of ["pizza_cafe","admin","local","pizza_restore_","pizza_restore_"+other+".foo"])A.throws(()=>dbName(name));
 A.equal(dbName("pizza_restore_"+other),"pizza_restore_"+other);
});
