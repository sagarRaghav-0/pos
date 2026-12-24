export function settlement(raw: unknown, due: number) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
        Object.keys(raw).some(k => !["method","received","expected"].includes(k))) return null;
    const {method,received,expected} = raw as Record<string,unknown>;
    if (!Number.isSafeInteger(due) || due < 0 || expected !== due ||
        typeof received !== "number" || !Number.isSafeInteger(received) || received < due) return null;
    if (method !== "Cash" && method !== "UPI" && method !== "Card") return null;
    if (method !== "Cash" && (received !== due || due === 0)) return null;
    if (!due && received) return null;
    return {method,received,amount:due,change:received-due};
}
