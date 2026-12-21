export type Rules = {
    version: number;
    taxMode: "Off" | "Added" | "Included";
    taxBps: number;
    maxDiscountBps: number;
};
export const initialRules: Rules = { version: 0, taxMode: "Off", taxBps: 0, maxDiscountBps: 10000 };

function integer(value: unknown, max: number): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;
}
export function parseRules(input: unknown): Rules {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).some(k => !Object.hasOwnProperty.call(initialRules, k))) throw Error("Invalid fields");
    const { version, taxMode, taxBps, maxDiscountBps } = input as Record<string, unknown>;
    if (!integer(version, Number.MAX_SAFE_INTEGER - 1) ||
        (taxMode !== "Off" && taxMode !== "Added" && taxMode !== "Included") ||
        !integer(taxBps, 10000) || !integer(maxDiscountBps, 10000) ||
        (taxMode === "Off" && taxBps !== 0)) throw Error("Invalid billing settings");
    return { version, taxMode, taxBps, maxDiscountBps };
}
export function discountAllowed(subtotal: number, kind: "Percent" | "Fixed", value: number, rules: Rules) {
    if (!integer(subtotal, Number.MAX_SAFE_INTEGER) || !integer(value, Number.MAX_SAFE_INTEGER)) return false;
    if (kind === "Percent") return value <= rules.maxDiscountBps;
    return kind === "Fixed" && BigInt(value) * BigInt(10000) <= BigInt(subtotal) * BigInt(rules.maxDiscountBps);
}
