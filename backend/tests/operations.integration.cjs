// Run with node --import tsx --test tests/operations.integration.cjs.
// Requires a local replica set. Only a newly named temporary database is used.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const mongoose=require("mongoose");
const {Order}=require("../src/routes/saveOrder");
const {Employee}=require("../src/models/Employee");
const {paymentRoutes}=require("../src/routes/payments.routes");
const {tablesRoutes}=require("../src/routes/tables.routes");
const {historyRoutes}=require("../src/routes/history.routes");
const {Drawer,registerRoutes}=require("../src/routes/register.routes");
const {deliveries}=require("../src/routes/delivery.routes");
const {expenseRoutes}=require("../src/routes/expenses.routes");

const scope={businessId:"a".repeat(24),outletId:"b".repeat(24)};
const owner={...scope,userId:"test-owner",role:"OWNER"};

// Exercise the mounted handlers with an already authenticated owner.
async function request(router,path,body,id,query={}){
    const method=body?"post":"get";
    const layer=router.stack.find(l=>l.route?.path===path&&l.route.methods[method]);
    const req={method:method.toUpperCase(),params:{id,outletId:scope.outletId},body,query};
    let status=200,result;
    const res={locals:{businessAccess:owner},set(){},status(n){status=n;return this},json(data){result=data}};
    await layer.route.stack.at(-1).handle(req,res);
    return {status,...result};
}
async function order(extra={}){
    const _id=randomUUID();
    await Order.collection.insertOne({_id,...scope,__v:0,createdAt:new Date(),status:"PLACED",
        paymentStatus:"UNPAID",snapshot:{payable:15120,mode:"Takeaway",lines:[]},...extra});
    return _id;
}
test("cash reconciliation, historical payroll and dispatch",async t=>{
    const uri=process.env.POS_TEST_MONGO_URI;
    assert.match(uri||"",/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//,"Set POS_TEST_MONGO_URI to a local replica set");
    const dbName="pos_test_"+randomUUID().replaceAll("-","");
    await mongoose.connect(uri,{dbName});
    t.after(async()=>{
        try{if(mongoose.connection.name===dbName)await mongoose.connection.dropDatabase()}
        finally{await mongoose.disconnect()}
    });
    await Promise.all(Object.values(mongoose.models).map(model=>model.init()));
    const sale=await order(),partial=await order();
    const pay=(id,body)=>request(paymentRoutes,"/:id",{expected:15120,...body},id);
    const cash=()=>pay(sale,{method:"Cash",received:16000});
    const split=()=>pay(partial,{method:"Split",parts:[{method:"Cash",amount:5000},{method:"UPI",amount:10120}]});
    const cancelled=await order({status:"CANCELLED",paymentStatus:"PAID",payment:{method:"Cash",amount:15120},
        cancellation:{refundDue:15120,refundStatus:"PENDING"}});
    const refund=()=>request(historyRoutes,"/:id/refund",{version:0,due:15120,amount:1000,
        reason:"Test return",method:"Cash",returned:true},cancelled);
    const table=await order({snapshot:{mode:"Dine-in",table:"1",lines:[],payable:15120}});
    const board=await request(tablesRoutes,"/");
    assert.equal(board.cashOpen,false);
    const settle=()=>request(tablesRoutes,"/",{kind:"settle",source:"1",version:board.tables[0].version,
        method:"Cash",amount:15120,confirm:true});
    for(const action of [cash,split,settle,refund]){
        const response=await action();
        assert.equal(response.status,409);
        assert.equal(response.code,"SHIFT_CLOSED");
    }
    for(const id of [sale,partial,table])assert.equal((await Order.findById(id)).paymentStatus,"UNPAID");
    assert.equal((await Order.findById(cancelled)).cancellation.refundDue,15120);
    assert.equal((await pay(await order(),{method:"Card",received:15120})).status,200);
    assert.equal((await pay(await order(),{method:"UPI",received:15120})).status,200);
    assert.equal(await Drawer.countDocuments(),0);
    const shift=(kind,rev,amount)=>request(registerRoutes,"/",{kind,rev,amount,note:""});
    assert.equal((await shift("open",0,50000)).status,200);
    assert.equal((await request(tablesRoutes,"/")).cashOpen,true);
    assert.deepEqual((await Promise.all([cash(),cash()])).map(r=>r.status).sort(),[200,409]);
    for(const action of [split,settle,refund])assert.equal((await action()).status,200);
    const drawer=await Drawer.findOne();
    assert.equal(drawer.active.cash,35240);
    assert.equal(drawer.active.refunds,1000);
    assert.equal((await shift("close",drawer.rev,84240)).status,200);
    assert.equal((await pay(await order(),{method:"Cash",received:15120})).code,"SHIFT_CLOSED");

    const driver=await Employee.create({...scope,name:"Driver",role:"DELIVERY",clerkUserId:"test-driver"});
    const past=await request(expenseRoutes,"/",undefined,undefined,{month:"2024-02"});
    assert.equal(past.payroll.missing,0);
    assert.equal((await request(expenseRoutes,"/")).payroll.missing,1);
    const id=await order({status:"HANDED_OFF",snapshot:{mode:"Home delivery"}});
    const dispatch=(op,version)=>request(deliveries,"/",{op,id,employee:String(driver._id),version,note:""});
    assert.equal((await dispatch("assign",0)).status,200);
    for(const patch of [{role:"SERVING"},{role:"DELIVERY",isActive:false}]){
        await Employee.updateOne({_id:driver._id},patch);
        assert.equal((await dispatch("send",1)).status,400);
        assert.equal((await Order.findById(id)).dispatch.stage,"Assigned");
    }
    await Employee.updateOne({_id:driver._id},{isActive:true});
    assert.equal((await dispatch("send",1)).status,200);
    assert.equal((await dispatch("send",1)).status,409);
});
