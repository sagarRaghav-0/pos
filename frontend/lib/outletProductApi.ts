import { ProductApiError } from "@/lib/productApi";

import type {
    OutletProductResponse,
    OutletProductSettings,
} from "@/types/outletProduct";

// Clerk authentication token

type GetToken = () => Promise<string | null>;

// Validate document version

function validVersion(value: number) {
    return Number.isSafeInteger(value) && value >= 0;
}

// Outlet product API factory

export function outletProductApi(
    outletId: string,
    getToken: GetToken
) {
    const base =
        process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");

    // Shared request function

    async function request(
        productId: string,
        signal?: AbortSignal,
        input?: OutletProductSettings
    ): Promise<OutletProductResponse> {

        signal?.throwIfAborted();

        if (!base) {
            throw new Error("Backend API URL is missing.");
        }

        // Validate MongoDB IDs

        const id = /^[a-f0-9]{24}$/i;

        if (!id.test(outletId) || !id.test(productId)) {
            throw new Error("Invalid outlet or product ID.");
        }

        let body: string | undefined;

        // Prepare update request

        if (input !== undefined) {

            const {
                productVersion,
                settingsVersion,
                isAvailable,
                isOutOfStock,
                variantOverrides,
            } = input;

            // null represents first-time settings
            // Zero represents an existing record

            if (
                !validVersion(productVersion) ||
                (
                    settingsVersion !== null &&
                    !validVersion(settingsVersion)
                )
            ) {
                throw new Error(
                    "Invalid version. Reload the outlet settings."
                );
            }

            body = JSON.stringify({
                productVersion,
                settingsVersion,
                isAvailable,
                isOutOfStock,
                variantOverrides,
            });
        }

        // Retrieve authentication token

        const token = await getToken();

        signal?.throwIfAborted();

        if (!token) {
            throw new ProductApiError(
                "Please sign in again.",
                401
            );
        }

        // Generate endpoint

        const url =
            `${base}/api/outlets/${outletId}/products/${productId}/outlet-settings`;

        // Execute request

        const response = await fetch(url, {
            method: body === undefined ? "GET" : "PUT",

            headers: {
                Authorization: `Bearer ${token}`,

                ...(body !== undefined && {
                    "Content-Type": "application/json",
                }),
            },

            body,
            signal,
            cache: "no-store",
        });

        const { status } = response;

        // Authentication error

        if (status === 401) {
            throw new ProductApiError(
                "Please sign in again.",
                status
            );
        }

        // Permission error

        if (status === 403) {
            throw new ProductApiError(
                "You cannot manage this outlet's settings.",
                status
            );
        }

        // Optimistic concurrency protection

        if (status === 409) {
            throw new ProductApiError(
                "Product or outlet settings changed. Refresh before editing.",
                status
            );
        }

        // Read response

        const text = await response.text();

        signal?.throwIfAborted();

        const invalid = new ProductApiError(
            `Unexpected outlet settings response (${status}).`,
            status
        );

        let result;

        try {
            result = JSON.parse(text);
        } catch {
            throw invalid;
        }

        // Handle backend errors

        if (!response.ok || result?.success !== true) {
            throw new ProductApiError(
                typeof result?.message === "string"
                    ? result.message
                    : "Could not load or save outlet settings.",
                status
            );
        }

        // Verify response scope and structure

        const {
            settings,
            effective,
        } = result.data ?? {};

        if (
            effective?.outletId !== outletId.toLowerCase() ||
            effective?.productId !== productId.toLowerCase() ||
            !Array.isArray(effective?.variants) ||
            !Array.isArray(settings?.variantOverrides) ||
            !validVersion(settings.productVersion) ||
            (
                settings.settingsVersion !== null &&
                !validVersion(settings.settingsVersion)
            )
        ) {
            throw invalid;
        }

        return result;
    }

    return {

        // ------------------------------------------
        // GET OUTLET PRODUCT SETTINGS
        // ------------------------------------------

        getSettings(
            productId: string,
            signal?: AbortSignal
        ) {
            return request(productId, signal);
        },

        // ------------------------------------------
        // UPDATE OUTLET PRODUCT SETTINGS
        // ------------------------------------------

        updateSettings(
            productId: string,
            input: OutletProductSettings,
            signal?: AbortSignal
        ) {
            return request(productId, signal, input);
        },
    };
}