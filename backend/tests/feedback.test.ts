import {test} from "node:test";
import {strict as a} from "node:assert";
import {feedback,transition,reference,caseId} from "../src/services/feedback";
import {belongs} from "../src/services/archive";
const id="11223344-1111-4444-8888-123456789abc";
const input={id,kind:"Complaint",category:"Food",ref:" #12ab34CD ",rating:1,message:" Incorrect toppings "};
test("trim comment, normalize order reference and ignore fake identity",()=>{
    a.deepEqual(feedback({...input,by:"fake",status:"Resolved"}),{_id:id,kind:"Complaint",category:"Food",ref:"12ab34cd",rating:1,message:"Incorrect toppings"});
});
test("anonymous unrated feedback supported",()=>a.equal(feedback({...input,kind:"Feedback",ref:"",rating:null}).rating,null));
test("allow full order reference",()=>a.equal(reference("#"+id),id));
test("reject unsafe or incomplete links and malformed case IDs",()=>{
    for(const v of ["#","1234",".*","12345678$","123456789",{},null])a.throws(()=>reference(v));
    for(const v of ["",{},null,"12345678"])a.throws(()=>caseId(v));
});
test("rating must be a whole number from one to five",()=>{
    for(const rating of [0,6,"5",2.5,NaN])a.throws(()=>feedback({...input,rating}));
});
test("reject bad type, category and notes",()=>{
    for(const patch of [{kind:"Refund"},{category:"Invalid"},{message:" "},{message:"a".repeat(1001)},{message:"abc\0"}])a.throws(()=>feedback({...input,...patch}));
});
test("complaints can progress, resolve and reopen with notes",()=>{
    for(const [from,status] of [["Open","Resolved"],["Open","In progress"],["In progress","Resolved"],["Resolved","Open"]]){
        a.deepEqual(transition("Complaint",from,{status,note:"Test note",version:1}),{status,note:"Test note"});
    }
});
test("feedback is immutable and unsupported transitions fail",()=>{
    const cmd={version:0,status:"Resolved",note:"Replaced pizza"};
    a.throws(()=>transition("Feedback","Recorded",cmd));
    a.throws(()=>transition("Complaint","Resolved",cmd));
    for(const patch of [{note:""},{status:"Closed"},{version:-1},{version:0.5},{version:500}])a.throws(()=>transition("Complaint","Open",{...cmd,...patch}));
});
test("feedback backup scope excludes other outlets",()=>{
    const businessId="1".repeat(24),outletId="2".repeat(24);
    const scope={businessId,outletId,owner:"owner",mode:"outlet" as const};
    a.ok(belongs("CafeFeedback",{_id:id,businessId,outletId},scope));
    a.ok(!belongs("CafeFeedback",{_id:id,businessId,outletId:"3".repeat(24)},scope));
});
