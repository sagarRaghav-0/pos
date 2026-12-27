import {test} from "node:test";
import {strict as A} from "node:assert";
import {parsePrint,initialPrint as p} from "../src/services/printing";
import {sampleSlip,receipt,kot,newTickets,type Slip} from "../../frontend/components/pos/slips";
import {styleSheet} from "../../frontend/components/pos/printClient";
const stamp="2026-12-24T12:00:00.000Z";
const order={_id:"abc12345-001",createdAt:stamp,status:"HANDED_OFF",paymentStatus:"PAID",
    snapshot:{mode:"Dine-in",table:"7",tax:1515,deliveryPaise:0,subtotal:30300,discount:0,payable:31815,rules:{taxBps:500,taxMode:"Added"},lines:[]},
    payment:{at:stamp,method:"Split",amount:31815,received:31815,change:0,tableGroup:"1234abcd",parts:[{method:"UPI",amount:21815},{method:"Cash",amount:10000}]}};
const read=(doc:Slip)=>doc.lines.map(x=>x.text+" "+(x.right??"")).join("\n");
test("defaults and separate receipt and kitchen widths",()=>{
    A.deepEqual(parsePrint(p),p);
    for(const width of [58,80]){
        const settings=parsePrint({...p,width,kitchenWidth:width===58?80:58});
        A.equal(sampleSlip(settings,"Hisar",false).width,width);
        A.notEqual(sampleSlip(settings,"Hisar",true).width,width);
        A.ok(styleSheet(width).includes("width:"+width+"mm"));
    }
});
test("disabled printer suppresses automatic requests",()=>{
    const settings=parsePrint({...p,receipts:false,autoReceipt:true,kitchen:false,autoKitchen:true});
    A.ok(!settings.autoKitchen&&!settings.autoReceipt);
});
test("reject invalid paper and unexpected preferences",()=>{
    for(const patch of [{width:60},{width:"80"},{kitchenWidth:null},{autoKitchen:"yes"},{extra:true},{name:"x".repeat(65)},{footer:"A\nB"},{gstin:"123"}])
        A.throws(()=>parsePrint({...p,...patch}));
});
test("only embedded bounded PNG logos",()=>{
    for(const logo of ["data:image/svg+xml;base64,xxx","https://example.test/p.png","data:image/png;base64,iVBORw0KGgoAAA="])
        A.throws(()=>parsePrint({...p,logo}));
    const logo="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
    A.equal(parsePrint({...p,logo}).logo,logo);
});
test("sample receipt includes saved totals and cash change",()=>{
    const text=read(sampleSlip({...p,name:"Café",address:"Market Road",phone:"555",footer:"Visit again"},"Hisar",false));
    for(const v of ["SAMPLE","Café","Market Road","555","Hisar","Table 16","Extra Cheese","GST 5%","₹7.20","₹151.20","Change ₹8.80","Visit again"])A.ok(text.includes(v),v);
});
test("split reprint includes payment grouping and is labelled",()=>{
    const text=read(receipt(order,p,"Delhi",true));
    for(const v of ["DUPLICATE COPY","Table payment #1234ABCD","Cash ₹100.00","UPI ₹218.15","Total ₹318.15"])A.ok(text.includes(v),v);
});
test("unpaid cancelled bills cannot request payment",()=>{
    const text=read(receipt({...order,status:"CANCELLED",payment:undefined},p,"Delhi"));
    A.match(text,/No payment due/);A.doesNotMatch(text,/UNPAID|Thank you/);
});
test("refund status and recorded channel",()=>{
    const refunds=[{at:stamp,method:"Cash",amount:5000}];
    const slip=(refundDue:number)=>read(receipt({...order,status:"CANCELLED",cancellation:{refundDue,refunds}},p,"Hisar"));
    A.match(slip(26815),/Partly refunded/);A.match(slip(26815),/Refund due ₹268.15/);
    A.match(slip(26815),/Refund · Cash ₹50.00/);A.match(slip(0),/Fully refunded/);
});
test("addition KOT has no pricing or customer billing fields",()=>{
    const x=kot({id:"added123",orderId:"main1234",round:2,mode:"Dine-in",table:"3",createdAt:stamp,
        lines:[{quantity:2,name:"Pizza",size:"Small",extras:[{name:"Cheese",portions:2}]}]},p,"Hisar");
    A.match(read(x),/ADDITION · 2/);A.match(read(x),/MAIN1234/);A.match(read(x),/Cheese × 2 per item/);
    A.doesNotMatch(read(x),/₹|GST|Paid/);
});
test("ignore initial kitchen load and repeated polls",()=>{
    const seen=new Set<string>(),first={id:"a",status:"PLACED"},next={id:"b",status:"PLACED"};
    A.equal(newTickets(seen,[first],true).length,0);
    A.deepEqual(newTickets(seen,[first,next,next,{id:"c",status:"READY"}],false),[next]);
    A.equal(newTickets(seen,[next],false).length,0);
});
