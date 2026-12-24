import {test} from "node:test";
import {strict as assert} from "node:assert";
import {totals} from "../src/services/foodCost";
const base={ingredientId:"p",unit:"pcs",name:"Base",amount:1000,costPaise:1000};
const cheese={ingredientId:"c",unit:"g",name:"Cheese",amount:80000,costPaise:3067};
const use={orderId:"a",lines:[base,cheese]};
const sale={_id:"a",payment:{amount:10395},snapshot:{subtotal:9900,tax:495,discount:0,deliveryPaise:0,payable:10395,
    rules:{taxMode:"Added"},lines:[{productId:"p",name:"Pizza",quantity:1,linePaise:9900}]}};
const waste={kind:"Damaged",unit:"pcs",name:"Base",delta:-2000,changePaise:-2000};
test("Hisar unpaid orders and physical correction",()=>{
    const r=totals([],[],[use,{orderId:"b",lines:[base,{...cheese,amount:110000,costPaise:4217},{...base,ingredientId:"x",costPaise:null}]}],
        [waste,{...waste,kind:"Physical count",changePaise:3000}]);
    assert.deepEqual([r.kitchen.known,r.kitchen.unknown,r.waste.known,r.paid.gross,r.afterWaste],[9284,1,2000,null,null]);
});
test("added tax and waste",()=>{const r=totals([sale],[use],[],[waste]);assert.deepEqual([r.paid.net,r.paid.gross,r.afterWaste],[9900,5833,3833]);});
test("included tax, discount and delivery",()=>{
    const s={...sale,snapshot:{...sale.snapshot,rules:{taxMode:"Included"},deliveryPaise:595,discount:100}};
    assert.equal(totals([s],[use],[],[]).paid.net,9305);
});
test("missing movement hides margin",()=>assert.equal(totals([sale],[],[],[]).paid.percent,null));
test("unknown cost hides margin",()=>assert.equal(totals([sale],[{...use,lines:[{...base,costPaise:null}]}],[],[]).paid.gross,null));
test("unknown waste hides after-waste result",()=>assert.equal(totals([sale],[use],[],[{...waste,changePaise:null}]).afterWaste,null));
test("mixed tickets grouped once",()=>{
    const l=sale.snapshot.lines[0]!;
    const s={...sale,snapshot:{...sale.snapshot,lines:[l,{...l,productId:"q",linePaise:0}]}};
    const r=totals([s],[use],[],[]);assert.equal(r.products[0]?.name,"Mixed orders (combined)");assert.equal(r.products[0]?.known,4067);
});
test("duplicate movement",()=>assert.throws(()=>totals([sale],[use,use],[],[])));
test("invalid receipt",()=>assert.throws(()=>totals([{...sale,payment:{amount:2}}],[use],[],[])));
test("empty outlet",()=>assert.equal(totals([],[],[],[]).tickets,0));
