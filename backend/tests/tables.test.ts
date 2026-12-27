import {test} from "node:test";
import {strict as A} from "node:assert";
import {board,defaultTables,layout,plan} from "../src/services/tables";
const row=(table:string,n:number)=>({_id:table,createdAt:new Date(0),status:"PLACED",__v:0,snapshot:{table,payable:n,lines:[]}});
const orders=[row("a",10500),row("B",15300)];
const tables=board(["A","B","C"],orders);
const source={source:"A",version:tables[0].version};
const merge={...source,kind:"merge",target:"B",targetVersion:tables[1].version};
const settle={...source,kind:"settle",method:"Cash",amount:10500};
test("empty board defaults to twenty available tables",()=>A.equal(board(defaultTables,[]).filter(x=>!x.rows.length).length,20));
test("custom names and case insensitive duplicates",()=>{
 A.deepEqual(layout([" a1 ","Terrace 2"]),["a1","Terrace 2"]);
 for(const input of [[],[""],["A"," a "],["1,2"],Array(101).fill("1")])A.throws(()=>layout(input));
});
test("existing unconfigured tables stay accessible",()=>A.equal(board(["A"],orders)[1].total,15300));
test("move to free table only",()=>{
 A.equal(plan(tables,{...source,kind:"move",target:"C",targetVersion:tables[2].version}).kind,"move");
 A.throws(()=>plan(tables,{...merge,kind:"move"}));
});
test("merge into occupied destination only",()=>{
 A.equal(plan(tables,merge).kind,"merge");
 A.throws(()=>plan(tables,{...merge,target:"C",targetVersion:tables[2].version}));
 A.throws(()=>plan(tables,{...merge,target:"A",targetVersion:source.version}));
});
test("merge rejects stale destination",()=>A.throws(()=>plan(tables,{...merge,targetVersion:"old"})));
test("group total uses original payable values",()=>{
 const group=board(["A"],[orders[0],row("A",15300)]);
 A.equal(group[0].total,25800);
 A.equal(plan(group,{...settle,version:group[0].version,amount:25800}).kind,"settle");
});
test("exact payment and supported channel required",()=>{
 for(const method of ["Cash","Card","UPI"])A.equal(plan(tables,{...settle,method}).kind,"settle");
 for(const amount of [10501,10499,"10500",0])A.throws(()=>plan(tables,{...settle,amount}));
 A.throws(()=>plan(tables,{...settle,method:"Split"}));
});
test("changed order or released table blocks replay",()=>{
 A.throws(()=>plan(board(["A"],[{...orders[0],__v:1}]),settle));
 A.throws(()=>plan(board(["A"],[]),settle));
});
