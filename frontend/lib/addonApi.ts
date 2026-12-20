import type {
    AddonAssignmentsResponse, AddonGroupListResponse, AddonGroupQueryOptions,
    AddonGroupResponse, AddonGroupStatusInput, CreateAddonGroupInput,
    OutletAddonResponse, OutletAddonSettings, UpdateAddonAssignmentsInput,
    UpdateAddonAssignmentsResponse, UpdateAddonGroupInput,
} from "@/types/addon";

type GetToken = () => Promise<string | null>;
type Body = CreateAddonGroupInput | UpdateAddonGroupInput | AddonGroupStatusInput
    | UpdateAddonAssignmentsInput | OutletAddonSettings;

export class AddonApiError extends Error {
    readonly status: number;
    constructor(message: string, status: number) {
        super(message);
        this.name = "AddonApiError";
        this.status = status;
    }
}

function id(value: string): string {
    if (typeof value !== "string" || !/^[a-f0-9]{24}$/i.test(value)) {
        throw new Error("Invalid add-on, outlet or product ID.");
    }
    return value.toLowerCase();
}

function version(value: number): number {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error("Invalid version. Refresh before editing.");
    }
    return value;
}

export function addonApi(outletId: string, getToken: GetToken) {
    const base = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");

    async function request<T>(
        path: string,
        method: "GET" | "POST" | "PATCH" | "PUT",
        input?: Body,
        signal?: AbortSignal
    ): Promise<T> {
        signal?.throwIfAborted();
        if (!base) throw new Error("Backend API URL is missing.");
        const url = `${base}/api/outlets/${id(outletId)}/addon-groups${path}`;
        const body = input === undefined ? undefined : JSON.stringify(input);
        const token = await getToken();
        signal?.throwIfAborted();
        if (!token) throw new AddonApiError("Please sign in again.", 401);

        const response = await fetch(url, {
            method, body, signal, cache: "no-store",
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body !== undefined && { "Content-Type": "application/json" }),
            },
        });
        const { status } = response;
        if (status === 401) throw new AddonApiError("Please sign in again.", status);
        if (status === 403) throw new AddonApiError("Owner access is required.", status);

        const text = await response.text();
        signal?.throwIfAborted();
        const invalid = new AddonApiError(`Unexpected add-on API response (${status}).`, status);
        let result: unknown;
        try {
            result = JSON.parse(text);
        } catch {
            throw invalid;
        }
        if (!result || typeof result !== "object") throw invalid;
        // Preserve server messages for conflicts. Never retry stale writes automatically.
        if (!response.ok || !("success" in result) || result.success !== true) {
            throw new AddonApiError(
                "message" in result && typeof result.message === "string"
                    ? result.message : "Add-on operation failed.", status
            );
        }
        if (!("data" in result) || !result.data || typeof result.data !== "object") throw invalid;
        const data = result.data;
        if (path.endsWith("/outlet-settings")) {
            if (!("settings" in data) || !data.settings || typeof data.settings !== "object" ||
                !("optionOverrides" in data.settings) || !Array.isArray(data.settings.optionOverrides) ||
                !("effective" in data) || !data.effective || typeof data.effective !== "object" ||
                !("options" in data.effective) || !Array.isArray(data.effective.options) ||
                !("outletId" in data.effective) || data.effective.outletId !== id(outletId) ||
                !("addonGroupId" in data.effective) || data.effective.addonGroupId !== path.split("/")[1]) {
                throw invalid;
            }
        } else if (path.endsWith("/products")) {
            if (method === "GET") {
                if (!("group" in data) || !data.group || !("products" in data) ||
                    !Array.isArray(data.products)) throw invalid;
            } else if (!("changed" in data) || !Array.isArray(data.changed)) throw invalid;
        } else if (method === "GET" && !path.startsWith("/")) {
            if (!Array.isArray(data) || !("count" in result) || result.count !== data.length) throw invalid;
        } else if (!("_id" in data) || !("options" in data) || !Array.isArray(data.options)) {
            throw invalid;
        }
        return result as T;
    }

    return {
        async getAddonGroups(options: AddonGroupQueryOptions = {}) {
            return request<AddonGroupListResponse>(
                options.includeInactive ? "?includeInactive=true" : "", "GET", undefined, options.signal
            );
        },
        async getAddonGroupById(groupId: string, signal?: AbortSignal) {
            return request<AddonGroupResponse>(`/${id(groupId)}`, "GET", undefined, signal);
        },
        async createAddonGroup(input: CreateAddonGroupInput) {
            return request<AddonGroupResponse>("", "POST", input);
        },
        async updateAddonGroup(groupId: string, input: UpdateAddonGroupInput) {
            version(input.__v);
            return request<AddonGroupResponse>(`/${id(groupId)}`, "PATCH", input);
        },
        async activateAddonGroup(groupId: string, input: AddonGroupStatusInput) {
            return request<AddonGroupResponse>(`/${id(groupId)}/activate`, "PATCH", {
                __v: version(input.__v),
            });
        },
        async deactivateAddonGroup(groupId: string, input: AddonGroupStatusInput) {
            return request<AddonGroupResponse>(`/${id(groupId)}/deactivate`, "PATCH", {
                __v: version(input.__v),
            });
        },
        async getGroupProducts(groupId: string, signal?: AbortSignal) {
            return request<AddonAssignmentsResponse>(`/${id(groupId)}/products`, "GET", undefined, signal);
        },
        async updateGroupProducts(groupId: string, input: UpdateAddonAssignmentsInput) {
            return request<UpdateAddonAssignmentsResponse>(`/${id(groupId)}/products`, "PATCH", {
                groupVersion: version(input.groupVersion),
                products: input.products.map(row => ({
                    productId: id(row.productId), __v: version(row.__v), assigned: row.assigned,
                })),
            });
        },
        async getOutletAddonSettings(groupId: string, signal?: AbortSignal) {
            return request<OutletAddonResponse>(`/${id(groupId)}/outlet-settings`, "GET", undefined, signal);
        },
        // PUT replaces every override. Preserve null for inherited prices and zero for free items.
        async updateOutletAddonSettings(groupId: string, input: OutletAddonSettings) {
            return request<OutletAddonResponse>(`/${id(groupId)}/outlet-settings`, "PUT", {
                groupVersion: version(input.groupVersion),
                settingsVersion: input.settingsVersion === null ? null : version(input.settingsVersion),
                isAvailable: input.isAvailable,
                isOutOfStock: input.isOutOfStock,
                optionOverrides: input.optionOverrides.map(row => ({
                    optionId: id(row.optionId), pricePaise: row.pricePaise,
                    isAvailable: row.isAvailable, isOutOfStock: row.isOutOfStock,
                })),
            });
        },
    };
}
