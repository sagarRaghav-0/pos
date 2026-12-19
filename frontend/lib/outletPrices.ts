import type { OutletProductData } from "@/types/outletProduct";

export type PriceSummary = {
    canSell: boolean;
    reason: string | null;
    minPricePaise: number | null;
    maxPricePaise: number | null;
    custom: boolean;
};

export function summarize({ effective }: OutletProductData): PriceSummary {
    const { canSell, reason, minPricePaise, maxPricePaise, variants } = effective;
    return {
        canSell, reason, minPricePaise, maxPricePaise,
        custom: variants.some(v => v.canSell && v.overridePricePaise != null)
    };
}

function validPrice(n: unknown) {
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

export async function getOutletPrices(
    outletId: string, getToken: () => Promise<string | null>, signal: AbortSignal
): Promise<Record<string, PriceSummary>> {
    const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
    const id = /^[a-f0-9]{24}$/i;
    if (!base || !id.test(outletId)) throw new Error("Invalid outlet or API URL.");
    const token = await getToken();
    signal.throwIfAborted();
    if (!token) throw new Error("Please sign in again.");
    const response = await fetch(`${base}/api/outlets/${outletId}/price-summary`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
    });
    if (!response.ok) throw new Error(`Outlet prices failed (${response.status}).`);
    const result = await response.json();
    if (result?.success !== true || result.outletId !== outletId.toLowerCase() ||
        !Array.isArray(result.data)) throw new Error("Invalid outlet price response.");
    const prices: Record<string, PriceSummary> = {};
    for (const row of result.data) {
        const s = row?.summary;
        if (!s || !id.test(row.productId) || typeof s.custom !== "boolean" ||
            typeof s.canSell !== "boolean") continue;
        if (s.canSell && (!validPrice(s.minPricePaise) || !validPrice(s.maxPricePaise) ||
            s.minPricePaise > s.maxPricePaise)) continue;
        prices[outletId + ":" + row.productId] = s;
    }
    return prices;
}
