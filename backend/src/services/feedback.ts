export class FeedbackError extends Error {}
function check(ok:unknown,message:string):asserts ok{
    if(!ok)throw new FeedbackError(message);
}
export function reference(v:unknown){
    check(typeof v==="string"&&v.length<=40,"Check the order reference.");
    const ref=v.trim().replace(/^#/,"").toLowerCase();
    check(!v.trim()||/^(?:[a-f0-9]{8}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(ref),"Use the 8-character order reference or full order ID.");
    return ref;
}
export function caseId(v:unknown){
    check(typeof v==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v),"Invalid case ID.");
    return v;
}
function note(v:unknown){
    check(typeof v==="string"&&v.length<=1000&&v.trim().length>=3&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v),"Enter a note of 3–1,000 characters.");
    return v.trim();
}
export function feedback(input:any){
    const _id=caseId(input?.id);
    const {kind,category,rating}=input;
    check(kind==="Feedback"||kind==="Complaint","Choose feedback or complaint.");
    check(typeof category==="string"&&["Food","Service","Delivery","Billing","Cleanliness","Other"].includes(category),"Choose a category.");
    check(rating===null||Number.isInteger(rating)&&rating>=1&&rating<=5,"Choose a rating from 1 to 5 or leave it unrated.");
    return {_id,category,kind,rating:rating as number|null,message:note(input.message),ref:reference(input.ref)};
}
export function transition(kind:string,status:string,input:any){
    check(kind==="Complaint","Only complaints have a resolution status.");
    const allowed:Record<string,string[]>={"Open":["In progress","Resolved"],"In progress":["Resolved","Open"],"Resolved":["Open"]};
    const next=input?.status;
    check(typeof next==="string"&&Object.hasOwn(allowed,status)&&allowed[status].includes(next),"Choose a valid next status.");
    check(Number.isSafeInteger(input.version)&&input.version>=0&&input.version<500,"Reload this complaint or check its history limit.");
    return {status:next,note:note(input.note)};
}
