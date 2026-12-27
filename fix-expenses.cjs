const fs=require('node:fs'), path=require('node:path'),crypto=require('node:crypto');
const files=[["backend/src/routes/expenses.routes.ts", "a1d9c468c9c60ff188a00f37dfd22f2b384e7e492cffe8d5160ddd07ff6968da", "import {Router} from \"express\";\nimport mongoose,{Schema,type ClientSession} from \"mongoose\";\nimport {randomUUID} from \"node:crypto\";\nimport {requireBusinessAccess,type BusinessAccess} from \"../middlewares/business.middleware\";\nimport {Employee} from \"../models/Employee\";\nimport {Drawer,Archive} from \"./register.routes\";\nimport {Books} from \"./payroll.routes\";\nimport {today} from \"../services/payroll\";\nimport {range} from \"../services/reports\";\nimport {append,blank,category,defaults,ensure,exclusions,ExpenseError,labour,monthEnd,plan,registerRows,summarize,text,type Ledger} from \"../services/expenses\";\nconst Ledgers=mongoose.model(\"CafeOverhead\",new Schema({\n    _id:String,revision:Number,ledger:Schema.Types.Mixed\n},{versionKey:false,minimize:false}));\nconst Tags=mongoose.model(\"CafeExpenseTags\",new Schema({_id:String,names:[String]},{versionKey:false}));\nexport const expenseRoutes=Router({mergeParams:true});\nexpenseRoutes.use(requireBusinessAccess(\"OWNER\"));\nexpenseRoutes.use((req,res,next)=>{\n    res.set(\"Cache-Control\",\"private, no-store\");\n    const a:BusinessAccess=res.locals.businessAccess;\n    if(!a?.userId||!a.businessId||a.role!==\"OWNER\"||a.outletId!==String(req.params.outletId).toLowerCase()){\n        res.status(403).json({message:\"Owner access required.\"});return;\n    }\n    next();\n});\nconst branch=(a:BusinessAccess)=>a.businessId+\"/\"+a.outletId;\nasync function load(a:BusinessAccess,m:string,session:ClientSession){\n    const drawer=branch(a),_id=drawer+\"/\"+m;\n    const span=range(m+\"-01\",monthEnd(m));\n    const doc=await Ledgers.findById(_id).session(session).lean();\n    const ledger:Ledger=doc?.ledger??blank();\n    const active=await Drawer.findById(drawer).session(session).lean();\n    const archives=await Archive.find({drawer,\"shift.moves\":{$elemMatch:{kind:\"expense\",at:{$gte:span.start,$lt:span.end}}}})\n        .session(session).select(\"shift.opened shift.by shift.moves\").lean();\n    const shifts=archives.map(r=>r.shift);\n    if(active?.active)shifts.push(active.active);\n    return {_id,ledger,revision:doc?.revision??0,drawerRows:registerRows(shifts,m,ledger)};\n}\nexpenseRoutes.get(\"/\",async(req,res)=>{\n    const a:BusinessAccess=res.locals.businessAccess;\n    try{\n        const asOf=today(Date.now());\n        const month=req.query.month??asOf.slice(0,7);\n        ensure(typeof month===\"string\",\"Choose a month.\");\n        const end=monthEnd(month);\n        const result=await mongoose.connection.transaction(async session=>{\n            const {ledger,revision,drawerRows}=await load(a,month,session);\n            const tags=await Tags.findById(branch(a)).session(session).lean();\n            const scope={businessId:a.businessId,outletId:a.outletId};\n            const people=await Employee.find(scope).session(session).select(\"isActive\").lean();\n            const docs=await Books.find(scope).session(session).select(\"book.months.\"+month).lean();\n            const payroll=labour(month,people.map(p=>({active:p.isActive,book:docs.find(d=>d._id===scope.businessId+\":\"+scope.outletId+\":\"+p._id)?.book})));\n            return {month,asOf,end,revision,outletId:a.outletId,payroll,categories:[...new Set([...defaults,...(tags?.names??[])])],\n                exclusions,...summarize(ledger,drawerRows,asOf)};\n        });\n        res.json(result);\n    }catch(e){res.status(e instanceof ExpenseError?400:503).json({message:e instanceof ExpenseError?e.message:\"Could not load expenses. Refresh to retry.\"})}\n});\nexpenseRoutes.post(\"/\",async(req,res)=>{\n    const a:BusinessAccess=res.locals.businessAccess;\n    try{\n        const body=req.body??{};\n        const {month,revision,action}=body;\n        ensure(typeof month===\"string\"&&Number.isSafeInteger(revision),\"Refresh this report.\");\n        monthEnd(month);\n        const now=new Date(),at=now.toISOString(),id=randomUUID();\n        const entries=action===\"add\"?plan(body,today(+now),id):[];\n        ensure(!entries.length||entries[0].date.startsWith(month+\"-\"),\"Select a date in the report month.\");\n        await mongoose.connection.transaction(async session=>{\n            for(const item of entries.length?entries:[null]){\n                const target: string = item?.date.slice(0, 7) ?? month;\n                const current=await load(a,target,session);\n                if(target===month)ensure(current.revision===revision,\"Report changed. Refresh before saving.\");\n                const {ledger,drawerRows}=current;\n                let ref=\"\",previous=\"\",tag=\"\";\n                if(item){\n                    append(ledger,item,drawerRows);\n                    ref=item.id;tag=item.category;\n                }else if(action===\"classify\"){\n                    const move=drawerRows.find(r=>r.id===body.id);\n                    ensure(move,\"Drawer entry missing. Refresh.\");\n                    tag=exclusions.includes(body.category)?body.category:category(body.category);\n                    ref=move.id;previous=move.category;\n                    ledger.classifications[ref]=tag;\n                }else if(action===\"void\"){\n                    const entry=ledger.entries.find(e=>e.id===body.id);\n                    ensure(entry&&!entry.voidReason,\"Already voided or unavailable.\");\n                    entry.voidReason=text(body.reason);\n                    ref=entry.id;\n                }else throw new ExpenseError(\"Unknown action.\");\n                if(tag&&!defaults.includes(tag)&&!exclusions.includes(tag)){\n                    await Tags.updateOne({_id:branch(a)},{$addToSet:{names:tag}},{upsert:true,session});\n                }\n                ledger.history.push({id:ref,action,previous,at,by:a.userId});\n                const write=await Ledgers.updateOne({_id:current._id,revision:current.revision},\n                    {$set:{ledger},$inc:{revision:1}},{upsert:!current.revision,session});\n                ensure(write.modifiedCount||write.upsertedCount,\"Refresh to see the latest version.\");\n            }\n        });\n        res.json({success:true});\n    }catch(e){\n        res.status(e instanceof ExpenseError?409:500).json({message:e instanceof ExpenseError?e.message:\"Save unconfirmed. Refresh before retrying.\"});\n    }\n});\n"]];
const root=process.cwd();
for(const dir of ['backend','frontend']) if(!fs.existsSync(dir+'/package.json'))throw Error('Run from the pizza-cafe folder');
const backup=path.join(root,'.expenses-fix-backup-'+Date.now());
const pending=[];
for(const [name,hash,text] of files){
 const current=fs.existsSync(name)?fs.readFileSync(name,'utf8').replace(/\r\n/g,'\n'):null;
 if(current===text)continue;
 if((current===null?null:crypto.createHash('sha256').update(current).digest('hex'))!==hash)throw Error('Local changes in '+name+'. No files changed.');
 pending.push([name,hash,text]);
}
if(!pending.length){console.log("Already installed");verify();process.exit(process.exitCode||0)}
fs.mkdirSync(backup);
for(const [name,hash] of pending)if(hash){
 const dest=path.join(backup,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(name,dest);
}
fs.writeFileSync(path.join(backup,'new-files.json'),JSON.stringify(pending.filter(x=>!x[1]).map(x=>x[0])));
console.log('Backup',backup);
const changed=[];
try{
 for(const [name,hash,text] of pending){changed.push([name,hash]);fs.mkdirSync(path.dirname(name),{recursive:true});fs.writeFileSync(name,text)}
}catch(e){
 for(const [name,hash] of changed.reverse())if(hash)fs.copyFileSync(path.join(backup,name),name);else fs.rmSync(name,{force:true});
 throw e
}
console.log('Expense month type fix installed.');
verify();
function verify(){
 const {spawnSync}=require('node:child_process');
 function run(cwd,args){
   const r=spawnSync(process.execPath,args,{cwd,stdio:'inherit'});
   if(r.status!==0)process.exitCode=1;
 }
 for(const dir of ['backend','frontend']){
   const pkg=path.resolve(dir,'node_modules/typescript/package.json');
   console.log('Checking '+dir);
   if(!fs.existsSync(pkg)){console.error('Missing local TypeScript in '+dir);process.exitCode=1;continue}
   run(dir,[path.resolve(path.dirname(pkg),require(pkg).bin.tsc),'--noEmit']);
 }
 const tests=fs.readdirSync('backend/tests').filter(n=>n.endsWith('.test.ts')).sort().map(n=>'tests/'+n);
 if(fs.existsSync('backend/node_modules/tsx/package.json')&&tests.length)run('backend',['--import','tsx','--test',...tests]);
 else {console.error('Backend tests or tsx unavailable');process.exitCode=1}
 console.log(process.exitCode?'Source installed. Local checks incomplete or failed. Inspect errors before restart.':'Checks passed. Restart both servers.');
}
