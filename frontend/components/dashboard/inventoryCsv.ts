type Cell=string|number|null;
export type InventoryTable={title:string;headers:string[];rows:Cell[][];label:string;known:number;unknown:number;detail:string};
function field(value:Cell){
    if(value===null)return "";
    if(typeof value==="number")return String(value);
    const text=value.replace(/[\u0000-\u001f\u007f]+/g," ");
    const safe=/^[\s\u200b]*[=+@\-＝＋＠－]/u.test(text)?"'"+text:text;
    return '"'+safe.replace(/"/g,'""')+'"';
}
export function inventoryCsv(t:InventoryTable,outlet:string,period:string){
    const line=(cells:Cell[])=>cells.map(field).join(",");
    return "\ufeff"+[line(["Outlet","Period IST",...t.headers]),...t.rows.map(r=>line([outlet,period,...r]))].join("\r\n")+"\r\n";
}
