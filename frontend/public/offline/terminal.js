'use strict';
const $=id=>document.getElementById(id);
const money=n=>'₹'+(n/100).toFixed(2);
const short=id=>'#'+id.slice(0,8).toUpperCase();
function node(parent,tag,text,cls){
    const el=document.createElement(tag);el.textContent=text||'';if(cls)el.className=cls;parent.append(el);return el;
}
function notice(text,error=false){$('notice').textContent=text;$('notice').className=error?'error':'';}
function fail(err){notice(err.message||String(err),true);$('notice').scrollIntoView();}
function action(el,fn){
    el.onclick=async()=>{
        if(el.disabled)return;
        el.disabled=true;
        try{await fn();}catch(e){fail(e);}finally{el.disabled=false;}
    };
}
let db,scope,key,salt,version=0,state,actor,outlet,label,profile,frame,ready,installEvent;
let writes=Promise.resolve(),syncing=false;
const calls=new Map();
function database(){
    return new Promise((resolve,reject)=>{
        const open=indexedDB.open('cafe-offline-v1',1);
        open.onupgradeneeded=()=>open.result.createObjectStore('profiles');
        open.onsuccess=()=>resolve(open.result);
        open.onerror=()=>reject(open.error);
    });
}
function store(next){
    return new Promise((resolve,reject)=>{
        const tx=db.transaction('profiles',next?'readwrite':'readonly');
        const table=tx.objectStore('profiles');
        const get=scope?table.get(scope):table.getAllKeys();
        get.onsuccess=()=>{
            if(next){
                if((get.result?.version??0)!==version){tx.abort();return;}
                table.put(next,scope);
            }
        };
        tx.oncomplete=()=>resolve(get.result);
        tx.onabort=()=>reject(tx.error||Error('Another tab changed this profile. Reload before continuing.'));
    });
}
function change(fn){
    const job=writes.then(async()=>{
        const next=fn(state);
        const encrypted=await seal(key,scope,next);
        await store({...encrypted,salt,version:version+1});
        state=next;version++;render();
    });
    writes=job.catch(()=>{});
    return job;
}
window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==frame?.contentWindow)return;
    if(e.data?.type==='cafe-ready')ready?.();
    if(e.data?.type==='cafe-response')calls.get(e.data.id)?.(e.data.result);
});
async function request(op,body){
    if(!navigator.onLine)throw Error('Offline. Waiting for connection.');
    if(!frame){
        frame=document.createElement('iframe');frame.hidden=true;
        await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>{frame.remove();frame=null;reject(Error('Open POS and sign in, then retry.'));},16000);
            ready=()=>{clearTimeout(timer);resolve();};
            frame.src='/offline-bridge';document.body.append(frame);
        });
    }
    const id=crypto.randomUUID();
    return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{calls.delete(id);reject(Error('No reply. Check POS login and retry.'));},22000);
        calls.set(id,result=>{clearTimeout(timer);calls.delete(id);resolve(result);});
        frame.contentWindow.postMessage({type:'cafe-request',id,actor,outlet,op,body},location.origin);
    });
}
async function catalog(){
    const response=await request('catalog');
    if(!response.ok||response.data?.menu?.outletId!==outlet)throw Error('Menu unavailable. Sign in with the original account and check outlet access.');
    return {...response.data,updated:Date.now()};
}
function menu(){
    $('products').replaceChildren();
    for(const p of state.menu.products){
        const box=node($('products'),'article');box.dataset.name=p.name.toLowerCase();
        node(box,'strong',p.name);
        const size=node(box,'select');size.setAttribute('aria-label','Size for '+p.name);
        for(const v of p.variants)node(size,'option',v.name+' · '+money(v.pricePaise)).value=v.variantId;
        const controls=[];
        for(const g of p.addonGroups){
            const list=node(box,'details');list.open=g.minSelections>0;
            node(list,'summary',g.name+' · choose '+g.minSelections+'–'+g.maxSelections);
            for(const o of g.options){
                const input=node(node(list,'label',o.name+' · '+money(o.pricePaise),'bar'),'input');
                input.type='number';input.min='0';input.value='0';input.max=o.maxQuantity??99;
                controls.push({input,g,o});
            }
        }
        action(node(box,'button','Add to order'),async()=>{
            const choices={};
            for(const {input,g,o} of controls){
                if(!input.checkValidity())throw Error('Check '+o.name+' portions.');
                if(+input.value)(choices[g.addonGroupId]??={})[o.optionId]=+input.value;
            }
            const item={productId:p.productId,variantId:size.value,choices,quantity:1};
            await change(s=>{
                const lines=[...s.lines,item];estimate({...s,lines});
                return {...s,lines};
            });
            controls.forEach(c=>c.input.value='0');
            notice(p.name+' added · '+state.lines.length+' lines in cart');
        });
    }
    $('search').oninput();
}
$('search').oninput=()=>{for(const box of $('products').children)box.hidden=!box.dataset.name.includes($('search').value.toLowerCase());};
function estimate(s){
    return calculate({mode:'Takeaway',name:'',phone:'',fee:0,lines:s.lines,discountMode:'Fixed',discount:0,version:s.rules.version},s.menu,s.rules);
}
function describe(line){
    return line.quantity+' × '+line.name+' · '+line.variant.name+line.extras.map(x=>' + '+x.name+' × '+x.portions).join('')+' · '+money(line.linePaise);
}
function render(){
    $('fresh').textContent='Menu saved '+new Date(state.updated).toLocaleString('en-IN')+' · Refresh at least every 24 hours.';
    $('cart').replaceChildren();
    const bill=state.lines.length?estimate(state):null;
    bill?.lines.forEach((line,i)=>{
        const box=node($('cart'),'article',describe(line));
        const original=state.lines[i];
        const bar=node(box,'div','','bar');
        for(const delta of [-1,1])action(node(bar,'button',delta===1?'+1':line.quantity===1?'Remove':'−1'),()=>change(s=>{
            if(s.lines[i]!==original||!s.lines[i])throw Error('Cart changed. Try again.');
            const lines=s.lines.map((x,j)=>i===j?{...x,quantity:x.quantity+delta}:x).filter(x=>x.quantity);
            if(lines.length)estimate({...s,lines});
            return {...s,lines};
        }));
    });
    $('total').textContent=bill?'Estimate '+money(bill.payable)+' · Tax '+money(bill.tax):'Empty cart';
    document.title=state.queue.length+' pending · Pizza Café';
    $('count').textContent=state.queue.length+' pending';
    $('pending').replaceChildren();$('history').replaceChildren();
    for(const row of state.queue){
        const box=node($('pending'),'article');
        node(box,'strong',short(row.id)+' · '+row.draft.mode+' '+row.draft.table+' · '+money(row.expected.payable));
        node(box,'small',new Date(row.created).toLocaleString());
        for(const item of row.expected.lines)node(box,'p',describe(item));
        if(row.issue){
            node(box,'p',row.issue,'error');
            action(node(box,'button','Retry unchanged'),async()=>{
                await change(s=>({...s,queue:s.queue.map(x=>x.id===row.id?{...x,issue:null}:x)}));sync();
            });
            if(!row.payload || (!row.uncertain && row.issue.startsWith('Table occupied.')))action(node(box,'button','Dismiss rejected order'),async()=>{
                if(confirm('Check POS order history first. Dismiss this rejected order from the device?'))await change(s=>({...s,queue:s.queue.filter(x=>x.id!==row.id||x.uncertain||!x.issue)}));
            });
        }else node(box,'small',row.payload?'Awaiting acknowledgement · Do not re-enter':'Waiting to sync');
    }
    for(const h of state.history)node($('history'),'p',short(h.id)+' · '+money(h.amount)+' · '+new Date(h.time).toLocaleString());
}
async function sync(){
    if(!state||syncing||!navigator.onLine||!state.queue.some(x=>!x.issue))return;
    syncing=true;
    $('status').textContent='Checking orders with POS…';
    try{
        for(const row of state.queue){
            if(row.issue)continue;
            const update=next=>change(s=>({...s,queue:s.queue.map(x=>x.id===row.id?next:x)}));
            let result;
            try{result=await deliver(row,outlet,request,update);}
            catch(e){
                await change(s=>({...s,queue:s.queue.map(x=>x.id===row.id&&x.payload?{...x,uncertain:true}:x)}));
                throw e;
            }
            if(result.issue){
                await change(s=>({...s,queue:s.queue.map(x=>x.id===row.id?{...x,issue:result.issue}:x)}));
            }else await change(s=>({...s,queue:s.queue.filter(x=>x.id!==row.id),
                history:[{id:row.id,time:Date.now(),amount:row.expected.payable},...s.history].slice(0,10)}));
        }
        $('status').textContent=state.queue.length?'Review remaining orders below.':'All orders synced · Check POS for payment.';
    }catch(err){
        $('status').textContent=err.message+' Retrying automatically.';
        frame?.remove();frame=null;
    }finally{syncing=false;}
}
function saveDetails(){
    const mode=$('mode').value,table=$('table').value;
    $('table').hidden=mode!=='Dine-in';
    change(s=>({...s,mode,table})).catch(fail);
}
$('mode').onchange=saveDetails;
$('table').oninput=saveDetails;
action($('save'),async()=>{
    await writes;
    const current=state.lines;
    const next=enqueue(state,$('mode').value,$('table').value);
    const row=next.queue.at(-1);
    if(!confirm([row.draft.mode+' '+row.draft.table,...row.expected.lines.map(describe),'Unpaid · '+money(row.expected.payable),'Queue and automatically submit when connected?'].join('\n')))return;
    await change(s=>{
        if(s.lines!==current)throw Error('Cart changed. Review again.');
        return {...s,queue:[...s.queue,row],lines:[],table:''};
    });
    $('table').value='';notice(short(row.id)+' saved locally. Check pending orders before re-entering.');sync();
});
action($('sync'),sync);
action($('refresh'),async()=>{
    if(state.lines.length)throw Error('Finish or remove cart items first.');
    const fresh=await catalog();
    await change(s=>{
        if(s.lines.length)throw Error('Cart changed. Try again.');
        return {...s,...fresh};
    });menu();notice('Menu updated. Existing pending orders retain their original estimates.');
});
$('lock').onclick=()=>location.reload();
function connection(){
    $('network').textContent=navigator.onLine?'Network online':'Offline · local only';
    if(navigator.onLine)sync();
}
window.addEventListener('online',connection);window.addEventListener('offline',connection);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false;});
action($('install'),async()=>{await installEvent.prompt();$('install').hidden=true;});
async function start(){
    if(window.top!==window.self||!window.isSecureContext||!navigator.serviceWorker||!crypto.subtle)throw Error('Open directly over HTTPS or localhost in a supported browser.');
    connection();
    const cached=await navigator.serviceWorker.getRegistration(location.href);
    if(!cached?.active||!cached.active.scriptURL.endsWith('/pos-sw.js')){
        if(cached?.active)throw Error('A different service worker controls this site. Check the installation.');
        await navigator.serviceWorker.register('/pos-sw.js');
        await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Offline setup timed out. Reload online.')),25000))]);
    }else if(navigator.onLine)cached.update().catch(()=>{});
    db=await database();
    const keys=await store();
    const selected=location.hash?decodeURIComponent(location.hash.slice(1)):'';
    if(selected){
        const info=JSON.parse(selected);
        if(!Array.isArray(info)||info.length!==3||!/^[a-f0-9]{24}$/i.test(info[0])||!info.every(x=>typeof x==='string'))throw Error('Open from POS.');
        if(!keys.some(k=>JSON.parse(k).slice(0,2).join('/')===info.slice(0,2).join('/')))keys.push(selected);
    }
    if(!keys.length)throw Error('First open Offline orders from POS / Billing while online.');
    for(const k of keys){
        const [id,user,name]=JSON.parse(k);
        const option=node($('profiles'),'option',name+' · '+id.slice(-5)+' / '+user.slice(-5));option.value=k;
        if(selected&&canonical(JSON.parse(selected).slice(0,2))===canonical([id,user]))option.selected=true;
    }
    async function choose(){
        scope=$('profiles').value;
        [outlet,actor,label]=JSON.parse(scope);
        $('pos').href='/pos?outletId='+encodeURIComponent(outlet);
        profile=await store();
        $('repeat').hidden=!!profile;
        $('unlock').textContent=profile?'Unlock orders':'Save menu on this device';
        $('hint').textContent=profile?'Use the passphrase for this device and account.':'Choose a unique passphrase of at least 12 characters. It cannot be recovered. Keep it separate from this device.';
    }
    await choose();
    $('profiles').onchange=async()=>{location.hash=encodeURIComponent($('profiles').value);location.reload();};
    $('gate').hidden=false;
    notice('Use a trusted browser profile. Clearing site data deletes unsynced orders.');
    action($('unlock'),async()=>{
        const pass=$('pass').value;
        if(pass.length<12||(!profile&&pass!==$('again').value))throw Error('Check the passphrase and confirmation.');
        $('pass').value='';$('again').value='';
        salt=profile?.salt??crypto.getRandomValues(new Uint8Array(16));
        key=await derive(pass,salt);
        if(profile){
            version=profile.version;
            try{state=await unseal(key,scope,profile);}catch{throw Error('Incorrect passphrase or damaged local data.');}
        }else{
            const fresh=await catalog();
            await change(()=>({...fresh,lines:[],queue:[],history:[]}));
        }
        $('gate').hidden=true;$('desk').hidden=false;$('name').textContent=label;
        $('mode').value=state.mode||'Takeaway';
        $('table').value=state.table||'';
        $('table').hidden=$('mode').value!=='Dine-in';
        render();menu();
        notice('Offline menu ready. Keep this tab open or bookmark it. Lock before leaving.');
        navigator.storage?.persist?.().catch(()=>{});
        sync();setInterval(sync,20000);
    });
}
start().catch(fail);
