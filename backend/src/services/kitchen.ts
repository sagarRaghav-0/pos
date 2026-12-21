export const stages = ["PLACED", "PREPARING", "READY"] as const;
export type Stage = typeof stages[number];
export function active(value: unknown): value is Stage {
    return stages.some(status => status === value);
}
export function advance(from: Stage) {
    return { PLACED: "PREPARING", PREPARING: "READY", READY: "HANDED_OFF" }[from];
}
type Row = { name:string; quantity:number; variant:{name:string}; extras:{name:string; portions:number}[] };
type Snapshot = { mode:string; table:string; lines:Row[] };
export function ticket(id:string, status:string, createdAt:Date, snapshot:Snapshot) {
    if (!active(status)) throw Error("Inactive ticket");
    return {
        id, status, createdAt:createdAt.toISOString(), mode:snapshot.mode,
        table:snapshot.mode === "Dine-in" ? snapshot.table : "",
        lines:snapshot.lines.map(line => ({
            name:line.name, size:line.variant.name, quantity:line.quantity,
            extras:line.extras.map(extra => ({name:extra.name, portions:extra.portions})),
        })),
    };
}
