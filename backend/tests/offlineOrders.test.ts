import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {quote} from '../src/services/quote';
const {enqueue,deliver,derive,seal,unseal}=require('../../frontend/public/offline/core.js');
const outletId='abc123';
function sample(){
    return {updated:Date.now(),menu:{outletId,products:[{name:'Pizza',productId:'a',variants:[{variantId:'s',name:'Small',pricePaise:9900}],
        addonGroups:[{addonGroupId:'t',name:'Extra',minSelections:0,maxSelections:1,options:[{name:'Cheese',optionId:'c',pricePaise:4500,maxQuantity:2}]}]}]},
        rules:{version:1,taxMode:'Added' as const,taxBps:500,maxDiscountBps:10000},queue:[],history:[],
        lines:[{productId:'a',variantId:'s',quantity:2,choices:{t:{c:1}}}]};
}
function order(){return enqueue(sample(),'Dine-in','16').queue[0];}
const ok=(row:any)=>({ok:true,data:{outletId,confirmation:'a'.repeat(64),snapshot:row.expected}});
for(const mode of ['Added','Included','Off'] as const)test('Offline matches server '+mode,()=>{
    const s=sample(),rules={...s.rules,taxMode:mode,taxBps:mode==='Off'?0:500};
    const next=enqueue({...s,rules},'Takeaway','');
    const q=next.queue[0];
    assert.deepEqual(q.expected,quote(q.draft,s.menu,rules));
    if(mode==='Added')assert.equal(q.expected.payable,30240);
    assert.equal(next.lines.length,0);
});
test('Reject expired menus, delivery, empty table, duplicate table and invalid portions',()=>{
    const s=sample();
    assert.throws(()=>enqueue({...s,updated:0},'Takeaway',''));
    assert.throws(()=>enqueue(s,'Home delivery',''));
    assert.throws(()=>enqueue(s,'Dine-in',' '));
    assert.throws(()=>enqueue({...s,queue:[order()]},'Dine-in','16'));
    s.lines[0].choices.t.c=3;assert.throws(()=>enqueue(s,'Takeaway',''));
});
test('Encrypted profile survives restart and is bound to user and outlet',async()=>{
    const salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive('fixture secret',salt);
    const s=enqueue(sample(),'Dine-in','16'),row=await seal(key,'user1/outlet1',s);
    assert.deepEqual(await unseal(await derive('fixture secret',salt),'user1/outlet1',structuredClone(row)),s);
    await assert.rejects(unseal(key,'user2/outlet1',row));
    await assert.rejects(unseal(key,'user1/outlet2',row));
    await assert.rejects(unseal(await derive('wrong secret',salt),'user1/outlet1',row));
});
test('Lost response then restart resubmits identical payload with one saved ID',async()=>{
    const q=order(),saved=new Map();let disk:any,calls=0;
    async function api(op:string,body:any){
        if(op==='quote'){calls++;return ok(q);}
        assert.deepEqual(disk.payload,body);
        if(!saved.has(body.orderId)){saved.set(body.orderId,JSON.stringify(body));throw Error('timeout');}
        assert.equal(JSON.stringify(body),saved.get(body.orderId));
        return {ok:true,data:{outletId,orderId:q.id,payable:q.expected.payable}};
    }
    await assert.rejects(deliver(q,outletId,api,(x:any)=>{disk=structuredClone(x);}),/timeout/);
    assert.ok((await deliver(disk,outletId,api,assert.fail)).accepted);
    assert.equal(calls,1);assert.equal(saved.size,1);
});
test('Changed add-on at same price blocks submission',async()=>{
    const q=order(),r=structuredClone(ok(q));r.data.snapshot.lines[0].extras[0].name='Other';
    assert.ok((await deliver(q,outletId,()=>r,assert.fail)).issue);
});
test('Failed persistence prevents POST',async()=>{
    const q=order();
    await assert.rejects(deliver(q,outletId,(op:string)=>{assert.equal(op,'quote');return ok(q);},()=>{throw Error('quota');}),/quota/);
});
test('Occupied table requires review',async()=>{
    const q=order();
    const result=await deliver(q,outletId,(op:string)=>op==='quote'?ok(q):{ok:false,rejected:true,status:400,message:'Occupied'},()=>{});
    assert.equal(result.issue,'Occupied');
});
test('Wrong acknowledgement and lost access retain order',async()=>{
    const q=order();
    for(const result of [{ok:false,status:403},{ok:true,data:{orderId:q.id,outletId:'other',payable:q.expected.payable}},{ok:true,data:{outletId,orderId:'wrong',payable:q.expected.payable}}]){
        await assert.rejects(deliver(q,outletId,(op:string)=>op==='quote'?ok(q):result,()=>{}));
    }
});
test('Service worker limits cached requests to static terminal',async()=>{
    const handlers:any={},origin='https://test.local';
    const self={location:{origin},addEventListener:(k:string,cb:any)=>handlers[k]=cb,skipWaiting:()=>{}};
    let list:string[]=[];
    const caches={open:async()=>({addAll:(items:string[])=>{list=items;},match:async()=>true})};
    runInNewContext(readFileSync('../frontend/public/pos-sw.js','utf8'),{URL,self,caches});
    let pending;handlers.install({waitUntil:(x:any)=>pending=x});await pending;
    for(const url of list)assert.ok(readFileSync('../frontend/public'+url).length);
    for(const path of ['/pos','/api/me','/offline-bridge','/offline/core.js?x=1','https://other.test/offline/core.js',...list]){
        let used=false;
        handlers.fetch({request:{method:'GET',url:new URL(path,origin).href},respondWith:()=>used=true});
        assert.equal(used,list.includes(path));
    }
    handlers.fetch({request:{method:'POST',url:origin+list[0]},respondWith:assert.fail});
});
test('Simulated device setup, disconnected checkout, conflicting tab, reload and reconnect',async()=>{
    const code=['core.js','terminal.js'].map(f=>readFileSync('../frontend/public/offline/'+f,'utf8')).join('\n');
    const records=new Map();
    function transaction(){
        let aborted=false;
        const tx:any={abort(){aborted=true;},objectStore(){
            function read(value:any){
                const req:any={result:structuredClone(value)};
                queueMicrotask(()=>{req.onsuccess();if(aborted)tx.onabort();else tx.oncomplete();});return req;
            }
            return {getAllKeys:()=>read([...records.keys()]),get:(k:string)=>read(records.get(k)),put:(v:any,k:string)=>records.set(k,structuredClone(v))};
        }};return tx;
    }
    const profile=JSON.stringify(['a'.repeat(24),'user_abc','Hisar']);
    const calls:string[]=[];
    function device(online:boolean){
        const handlers:any={},elements:any={},navigator={onLine:online,serviceWorker:{getRegistration:async()=>({active:{scriptURL:'https://example.test/pos-sw.js'},update:async()=>{}})}};
        function element(tag:string){
            const el:any={tag,value:'',dataset:{},children:[],replaceChildren(){this.children=[];},setAttribute(){},scrollIntoView(){},checkValidity:()=>true,
                append(child:any){
                    this.children.push(child);
                    if(child.tag==='option'&&(!this.value||child.selected))Object.defineProperty(this,'value',{configurable:true,get:()=>child.value,set:(v)=>child.value=v});
                    if(child.tag==='iframe')queueMicrotask(()=>reply(child,{type:'cafe-ready'}));
                }};
            if(tag==='iframe')el.contentWindow={postMessage({id,op,body}:any){
                calls.push(op);
                const s=sample();
                const data=op==='catalog'?{menu:{...s.menu,outletId:'a'.repeat(24)},rules:s.rules}:op==='quote'?
                    {outletId:'a'.repeat(24),snapshot:quote(body.draft,s.menu,s.rules),confirmation:'a'.repeat(64)}:
                    {orderId:body.orderId,outletId:'a'.repeat(24),payable:10395};
                queueMicrotask(()=>reply(el,{type:'cafe-response',id,result:{ok:true,data}}));
            }};
            return el;
        }
        const location={hash:'#'+encodeURIComponent(profile),origin:'https://example.test'};
        function reply(el:any,data:any){handlers.message({data,origin:location.origin,source:el.contentWindow});}
        const window:any={isSecureContext:true,addEventListener:(k:string,fn:any)=>handlers[k]=fn};window.self=window.top=window;
        const doc={body:element('body'),getElementById:(id:string)=>elements[id]??=element(id),createElement:element};
        for(const id of ['pass','again','desk','table','status','total'])doc.getElementById(id);
        const indexedDB={open(){const r:any={result:{transaction}};queueMicrotask(()=>r.onsuccess());return r;}};
        const ctx={crypto,TextEncoder,TextDecoder,navigator,location,window,document:doc,indexedDB,confirm:()=>true,setTimeout,clearTimeout,setInterval:()=>{}};
        runInNewContext(code,ctx);
        return {elements,navigator,handlers,run:(s:string)=>runInNewContext(s,ctx)};
    }
    async function login(d:any){
        await new Promise(r=>setImmediate(r));
        const el=d.elements;
        el.pass.value=el.again.value='long fixture phrase';
        assert.ok(el.unlock,el.notice.textContent);await el.unlock.onclick();
        assert.match(el.notice.textContent,/Offline menu ready/);
    }
    const a=device(true);await login(a);
    const b=device(false);await login(b);
    a.navigator.onLine=false;
    const add=(d:any)=>d.elements.products.children[0].children.at(-1).onclick();
    for(const d of [a,b])d.elements.products.children[0].children[1].value='s';
    await add(a);await add(b);
    assert.match(b.elements.notice.textContent,/Another tab/);
    a.elements.mode.value='Dine-in';a.elements.table.value='16';a.elements.mode.onchange();
    await a.run('writes');
    const c=device(false);await login(c);
    assert.equal(c.elements.table.value,'16');await c.elements.save.onclick();
    assert.equal(c.elements.count.textContent,'1 pending',c.elements.notice.textContent);
    assert.deepEqual(calls,['catalog']);
    const d=device(false);await login(d);assert.equal(d.elements.count.textContent,'1 pending');
    d.navigator.onLine=true;d.handlers.online();
    for(let i=0;i<100&&d.run('syncing');i++)await new Promise(r=>setTimeout(r,10));
    assert.equal(d.elements.count.textContent,'0 pending',d.elements.status.textContent);
    assert.deepEqual(calls,['catalog','quote','orders']);
});
