export const initialPrint={
    width:80, kitchenWidth:80, receipts:true, kitchen:true, autoReceipt:false, autoKitchen:false,
    name:"",address:"",phone:"",gstin:"",footer:"Thank you!",logo:""
};
export function parsePrint(raw:unknown){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Check print settings.");
    const p=raw as Record<string,unknown>;
    if(Object.keys(p).length!==Object.keys(initialPrint).length)throw Error("Check print settings.");
    function text(key:string,max:number){
        const value=p[key];
        if(typeof value!=="string"||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw Error("Check "+key+".");
        return value.trim();
    }
    function flag(key:string){
        const value=p[key];
        if(typeof value!=="boolean")throw Error("Invalid switch.");
        return value;
    }
    function width(value:unknown){
        if(value!==58&&value!==80)throw Error("Select 58 or 80 mm.");
        return value;
    }
    const logo=text("logo",60000);
    if(logo&&!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(logo))throw Error("Use a smaller PNG logo.");
    if(logo){
        const image=Buffer.from(logo.split(",")[1],"base64");
        if(image.length<33||image.toString("ascii",12,16)!=="IHDR"||[16,20].some(n=>image.readUInt32BE(n)<1||image.readUInt32BE(n)>384))
            throw Error("Invalid logo dimensions.");
    }
    const gstin=text("gstin",15).toUpperCase();
    if(gstin&&!/^[A-Z0-9]{15}$/.test(gstin))throw Error("Enter a 15-character GSTIN or leave it blank.");
    const receipts=flag("receipts"),kitchen=flag("kitchen");
    return {width:width(p.width),kitchenWidth:width(p.kitchenWidth),receipts,kitchen,
        autoReceipt:flag("autoReceipt")&&receipts,autoKitchen:flag("autoKitchen")&&kitchen,
        name:text("name",64),address:text("address",180),phone:text("phone",32),gstin,footer:text("footer",120),logo};
}
