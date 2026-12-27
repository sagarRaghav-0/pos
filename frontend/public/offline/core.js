'use strict';
// Quote engine from the POS backend. Keep in sync when changing billing rules.
const calculate=(()=>{

function discountAllowed(subtotal , kind , value , rules ) {
    integer(subtotal); integer(value);
    if (kind === "Percent") return value <= rules.maxDiscountBps;
    return kind === "Fixed" && BigInt(value) * BigInt(10000) <= BigInt(subtotal) * BigInt(rules.maxDiscountBps);
}

class BillError extends Error {}
function check(ok , message ) {
    if (!ok) throw new BillError(message);
}
function object(v , keys ) {
    check(v && typeof v === "object" && !Array.isArray(v), "Invalid order data.");
    if (keys) check(Object.keys(v).every(k => keys.includes(k)), "Unexpected order field.");
    return v ;
}
function integer(n , min = 0) {
    check(typeof n === "number" && Number.isSafeInteger(n) && n >= min, "Invalid quantity or amount.");
    return n;
}
function text(v , max ) {
    check(typeof v === "string" && v.length <= max, "Check the order details.");
    return v.trim();
}
function ratio(n , rate , denominator = 10000) {
    return Number((BigInt(n) * BigInt(rate) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));
}
function quote(raw , menu , rules ) {
    const data = object(raw, ["mode","table","name","phone","address","fee","lines","discountMode","discount","version"]);
    const mode = data.mode;
    check(mode === "Dine-in" || mode === "Takeaway" || mode === "Home delivery", "Choose an order type.");
    check(data.version === rules.version, "Business rules changed. Reload billing settings.");
    const table = mode === "Dine-in" ? text(data.table,24) : "";
    const name = mode !== "Dine-in" ? text(data.name,100) : "";
    const phone = mode !== "Dine-in" ? text(data.phone,24) : "";
    const address = mode === "Home delivery" ? text(data.address,400) : "";
    const deliveryPaise = integer(data.fee);
    check(mode !== "Dine-in" || table, "Enter the table number.");
    check(mode !== "Home delivery" || (name && phone && address), "Enter a name, phone and delivery address.");
    check(!phone || /^\+?[0-9 ()-]+$/.test(phone) && /^[0-9]{7,15}$/.test(phone.replace(/\D/g,"")), "Check the phone number.");
    check(mode === "Home delivery" || deliveryPaise === 0, "Delivery charge only applies to home delivery.");
    check(Array.isArray(data.lines) && data.lines.length, "Add an item first.");
    let subtotal = 0;
    const lines = data.lines.map((rawLine ) => {
        const line = object(rawLine, ["productId","variantId","quantity","choices"]);
        const p = menu.products.find(x => x.productId === line.productId);
        check(p, "Product unavailable. Check the outlet menu.");
        const variant = p.variants.find(x => x.variantId === line.variantId);
        check(variant, "Size unavailable for " + p.name + ".");
        const quantity = integer(line.quantity,1);
        const choices = object(line.choices, p.addonGroups.map(g => g.addonGroupId));
        let unitPaise = integer(variant.pricePaise);
        const extras = [];
        for (const g of p.addonGroups) {
            const selected = object(choices[g.addonGroupId] === undefined ? {} : choices[g.addonGroupId], g.options.map(o => o.optionId));
            const count = Object.keys(selected).length;
            check(count >= g.minSelections && count <= g.maxSelections, "Check selections for " + g.name + ".");
            for (const o of g.options) {
                if (!Object.prototype.hasOwnProperty.call(selected,o.optionId)) continue;
                const portions = integer(selected[o.optionId],1);
                check(o.maxQuantity == null || portions <= o.maxQuantity, "Too many portions of " + o.name + ".");
                unitPaise = integer(unitPaise + portions * integer(o.pricePaise));
                extras.push({groupId:g.addonGroupId,group:g.name,optionId:o.optionId,name:o.name,portions,pricePaise:o.pricePaise});
            }
        }
        const linePaise = integer(unitPaise * quantity);
        subtotal = integer(subtotal + linePaise);
        return { productId:p.productId, name:p.name, variant, quantity, extras, unitPaise, linePaise };
    });
    const kind = data.discountMode;
    const value = integer(data.discount);
    check((kind === "Percent" || kind === "Fixed") && discountAllowed(subtotal,kind,value,rules), "Discount exceeds the business limit.");
    const amounts=calculateAmounts(subtotal,kind,value,deliveryPaise,rules);
    return { mode, table, name, phone, address, lines, currency:"INR", rules, discountMode:kind , discountInput:value,
        deliveryPaise,...amounts };
}

function calculateAmounts(subtotal , kind , value , deliveryPaise , rules ){
    integer(subtotal);
    check(discountAllowed(subtotal,kind,value,rules),"Discount exceeds the business limit.");
    const discount = kind === "Fixed" ? value : ratio(subtotal,value);
    const net = subtotal - discount;
    const tax = ratio(net, rules.taxBps, rules.taxMode === "Included" ? 10000 + rules.taxBps : 10000);
    const payable = integer(net + deliveryPaise + (rules.taxMode === "Added" ? tax : 0));
    return {subtotal,discount,tax,payable};
}

return quote;})();
const bytes=s=>new TextEncoder().encode(s);
async function derive(pass,salt){
    const material=await crypto.subtle.importKey('raw',bytes(pass),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},material,
        {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(key,scope,data){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(scope)},key,bytes(JSON.stringify(data)));
    return {iv,cipher};
}
async function unseal(key,scope,row){
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:bytes(scope)},key,row.cipher);
    return JSON.parse(new TextDecoder().decode(raw));
}
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
function enqueue(state,mode,table){
    const {menu,rules,lines,updated}=state;
    if(Date.now()-updated>86400000||updated>Date.now()+60000)throw Error('Refresh the menu online before taking new orders.');
    if(!['Dine-in','Takeaway'].includes(mode))throw Error('Unsupported order type');
    const draft={mode,table:mode==='Dine-in'?table.trim():'',name:'',phone:'',address:'',fee:0,version:rules.version,
        discountMode:'Fixed',discount:0,lines};
    const expected=calculate(draft,menu,rules);
    if(draft.table && state.queue.some(q=>q.draft.table.toLowerCase()===draft.table.toLowerCase()))throw Error('That table already has a pending order.');
    return {...state,lines:[],queue:[...state.queue,{id:crypto.randomUUID(),created:Date.now(),draft,expected}]};
}
// Store the exact request durably before sending. A lost reply must never generate a second ID.
async function deliver(row,outlet,request,commit){
    function rejected(r){
        if(r?.ok)return false;
        if(r?.rejected && [400,409].includes(r.status))return r.message||'Rejected by POS';
        throw Error('Sync paused. Check the server and sign in to POS with the original account.');
    }
    if(!row.payload){
        const result=await request('quote',{draft:row.draft});
        const reason=rejected(result);
        if(reason)return {issue:reason};
        const data=result.data;
        if(data?.outletId!==outlet||!/^[0-9a-f]{64}$/.test(data.confirmation))throw Error('Invalid quote response');
        if(canonical(data.snapshot)!==canonical(row.expected))return {issue:'Menu or bill changed. Check current prices in POS.'};
        row={...row,payload:{draft:row.draft,confirmation:data.confirmation,orderId:row.id}};
        await commit(row);
    }
    const result=await request('orders',row.payload);
    const reason=rejected(result);
    if(reason)return {issue:reason};
    const data=result.data;
    if(data?.orderId!==row.id||data.outletId!==outlet||data.payable!==row.expected.payable)
        throw Error('Unverified response. Kept for retry. Check order history.');
    return {accepted:true};
}
if(typeof module!=='undefined')module.exports={calculate,enqueue,deliver,seal,unseal,derive};
