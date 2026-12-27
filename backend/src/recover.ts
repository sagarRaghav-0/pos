import "dotenv/config";
import mongoose from "mongoose";
import {readFile,stat} from "node:fs/promises";
import {createInterface} from "node:readline/promises";
import {Writable} from "node:stream";
import "./routes/onboarding";
import "./routes/pos.routes";
import {inspect,recover} from "./services/backup";
import {ArchiveError,limit,verify,fingerprint} from "./services/archive";

async function main(){
    const path=process.argv[2];
    verify(path&&process.stdin.isTTY,"Run from an interactive terminal with a backup file path.");
    const info=await stat(path);
    verify(info.isFile()&&info.size<=limit+52);
    const data=await readFile(path);
    console.log("Backup SHA-256",fingerprint(data));
    const silent=new Writable({write(_chunk,_encoding,cb){cb()}});
    const prompt=createInterface({input:process.stdin,output:silent,terminal:true});
    try{
        console.log("Enter your backup passphrase (hidden), then press Enter.");
        const password=await prompt.question("");
        const bundle=await inspect(data,password);
        const {mode,created,total,branches,counts}=bundle.meta;
        console.log("Verified",mode,created,"Outlets",branches.length,"Records",total);
        console.table(counts);
        console.log("Only restore your own trusted backup. Type RESTORE COPY to create a fresh database on the configured MongoDB deployment. Any other input cancels.");
        if(await prompt.question("")!=="RESTORE COPY"){console.log("Cancelled");return}
        const uri=process.env.MONGODB_URI;
        verify(uri,"MONGODB_URI missing.");
        const client=new mongoose.mongo.MongoClient(uri);
        try{
            const name=await recover(client,bundle);
            console.log("Verified recovery database",name,"Live database unchanged.");
        }finally{await client.close()}
    }finally{prompt.close()}
}
main().catch(e=>{console.error(e instanceof ArchiveError?e.message:"Recovery failed. Check the file, server environment, permissions and storage.");process.exitCode=1});
