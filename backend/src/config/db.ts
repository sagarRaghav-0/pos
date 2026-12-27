import {dbName} from "../services/archive";
import mongoose from "mongoose";

export const connectDB = async () => {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
        throw new Error("MONGODB_URI is missing");
    }

    const selected=process.env.POS_RECOVERY_DB?.trim();
    const name=selected?dbName(selected):"pizza_cafe";
    if(selected){
        const probe=new mongoose.mongo.MongoClient(uri);
        try{
            const marker=await probe.db(name).collection<{_id:string;status:string;mode:string}>("recovery_state")
                .findOne({_id:"backup",status:"ready",mode:"business"});
            if(!marker)throw Error("Only a verified full business recovery can be activated.");
        }finally{await probe.close()}
    }
    const conn = await mongoose.connect(uri, {dbName:name});

    console.log(`MongoDB connected: ${conn.connection.host}`);
    console.log(`Database: ${conn.connection.name}`);
};