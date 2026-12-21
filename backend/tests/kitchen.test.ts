import { test } from "node:test";
import { strict as assert } from "node:assert";
import { active, advance, ticket } from "../src/services/kitchen";

const snapshot={mode:"Dine-in",table:"5",phone:"hidden",payable:46116,lines:[
    {name:"Margherita Pizza",quantity:2,variant:{name:"Small",pricePaise:9900},
     extras:[{name:"Extra Cheese",portions:1,pricePaise:6500},{name:"Paneer",portions:1,pricePaise:8000}]}]};
const output=ticket("example","PLACED",new Date(0),snapshot);
test("Ticket keeps table, size and portions per pizza",()=>{
    assert.equal(output.table,"5");
    assert.deepEqual(output.lines,[{name:"Margherita Pizza",size:"Small",quantity:2,
        extras:[{name:"Extra Cheese",portions:1},{name:"Paneer",portions:1}]}]);
});
test("No prices, payment totals or customer contact",()=>{
    assert.doesNotMatch(JSON.stringify(output),/pricePaise|payable|phone|hidden/);
    assert.equal(ticket("id","READY",new Date(),{...snapshot,mode:"Takeaway"}).table,"");
});
test("Only active stages advance and handoff ends the queue",()=>{
    assert.equal(advance("PLACED"),"PREPARING");assert.equal(advance("PREPARING"),"READY");
    assert.equal(advance("READY"),"HANDED_OFF");
    for(const val of ["HANDED_OFF","CANCELLED",null,"toString"])assert.equal(active(val),false);
});
