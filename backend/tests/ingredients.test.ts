import {test} from "node:test";
import {strict as assert} from "node:assert";
import {parseIngredient,permitted} from "../src/services/ingredients";
const base={name:"  Mozzarella   Cheese ",category:"Dairy",unit:"g"};
const patch={name:"Mozzarella Cheese",category:"Dairy",active:false,version:0};
test("names normalize before uniqueness checks",()=>{
    const a=parseIngredient(base,false),b=parseIngredient({...base,name:"MOZZARELLA cheese"},false);
    assert.equal(a?.fields.name,"Mozzarella Cheese");assert.equal(a?.fields.nameKey,b?.fields.nameKey);
});
test("base units and required labels",()=>{
    for(const unit of ["g","ml","pcs"])assert.ok(parseIngredient({...base,unit},false));
    for(const bad of [{unit:"kg"},{name:" "},{category:""},{name:"a".repeat(81)},{category:4}])
        assert.equal(parseIngredient({...base,...bad},false),null);
});
test("scope, audit fields and unit changes are rejected",()=>{
    for(const bad of [{businessId:"other"},{outletId:"other"},{createdBy:"x"},{active:false},{version:1}])
        assert.equal(parseIngredient({...base,...bad},false),null);
    assert.equal(parseIngredient({...patch,unit:"ml"},true),null);
});
test("archive and restore require a valid version",()=>{
    for(const version of [-1,0.2,"0",undefined])assert.equal(parseIngredient({...patch,version},true),null);
    assert.equal(parseIngredient(patch,true)?.fields.active,false);
    assert.equal(parseIngredient({...patch,active:true,version:1},true)?.fields.active,true);
});
test("only owners write, managers can read",()=>{
    assert.ok(permitted("OWNER",true)&&permitted("MANAGER",false));
    for(const role of ["MANAGER","CASHIER","KITCHEN"])assert.equal(permitted(role,true),false);
    for(const role of ["CASHIER","KITCHEN"])assert.equal(permitted(role,false),false);
});
