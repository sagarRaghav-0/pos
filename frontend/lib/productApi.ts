import type {
    CreateProductInput,
    ProductListResponse,
    ProductQueryOptions,
    ProductResponse,
    UpdateProductInput,
} from "@/types/product";

type GetToken = () => Promise<string | null>;

type RequestOptions = {
    method?: "GET" | "POST" | "PATCH";
    body?: CreateProductInput | UpdateProductInput | FormData;
    signal?: AbortSignal;
};

export class ProductApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "ProductApiError";
        this.status = status;
    }
}

function validateId(value: string, fieldName: string) {
    if (!/^[a-f0-9]{24}$/i.test(value)) {
        throw new Error(`Invalid ${fieldName} ID.`);
    }
}

function validateVersion(version: number) {
    if (!Number.isSafeInteger(version) || version < 0) {
        throw new Error("Invalid product version. Refresh and try again.");
    }
}

export function productApi(outletId: string, getToken: GetToken) {
    const baseURL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");

    async function request<T>(
        endpoint: string,
        options: RequestOptions = {}
    ): Promise<T> {
        if (!baseURL) throw new Error("Backend API URL is missing.");
        validateId(outletId, "outlet");

        const { signal, method = "GET" } = options;
        signal?.throwIfAborted();
        const token = await getToken();
        signal?.throwIfAborted();

        if (!token) {
            throw new ProductApiError("Please sign in again.", 401);
        }

        const headers = new Headers({ Authorization: `Bearer ${token}` });
        let body: BodyInit | undefined;

        if (options.body instanceof FormData) {
            // Fetch generates the multipart boundary for the file and __v.
            body = options.body;
        } else if (options.body !== undefined) {
            headers.set("Content-Type", "application/json");
            body = JSON.stringify(options.body);
        }

        const url = `${baseURL}/api/outlets/${outletId}/products${endpoint}`;
        const response = await fetch(url, {
            method,
            headers,
            body,
            cache: "no-store",
            signal,
        });

        if (response.status === 401) {
            throw new ProductApiError(
                "Your session has expired. Please sign in again.", 401
            );
        }
        if (response.status === 403) {
            throw new ProductApiError(
                "You do not have permission to perform this action.", 403
            );
        }

        if (!response.headers.get("content-type")?.includes("application/json")) {
            throw new ProductApiError(
                `Unexpected server response (${response.status}).`, response.status
            );
        }

        const data = await response.json();
        if (!response.ok || data?.success !== true) {
            throw new ProductApiError(
                typeof data?.message === "string"
                    ? data.message
                    : "Product operation failed.",
                response.status
            );
        }
        return data as T;
    }

    return {
        async getProducts(options: ProductQueryOptions = {}) {
            const params = new URLSearchParams();
            if (options.categoryId) {
                validateId(options.categoryId, "category");
                params.set("categoryId", options.categoryId);
            }
            if (options.includeInactive) params.set("includeInactive", "true");

            const query = params.toString();
            return request<ProductListResponse>(
                query ? `?${query}` : "",
                { signal: options.signal }
            );
        },

        async getProductById(
            productId: string,
            includeInactive = false,
            signal?: AbortSignal
        ) {
            validateId(productId, "product");
            const query = includeInactive ? "?includeInactive=true" : "";
            return request<ProductResponse>(`/${productId}${query}`, { signal });
        },

        async createProduct(input: CreateProductInput) {
            validateId(input.categoryId, "category");
            return request<ProductResponse>("", { method: "POST", body: input });
        },

        async updateProduct(productId: string, input: UpdateProductInput) {
            validateId(productId, "product");
            validateVersion(input.__v);
            if (input.categoryId !== undefined) {
                validateId(input.categoryId, "category");
            }
            return request<ProductResponse>(`/${productId}`, {
                method: "PATCH",
                body: input,
            });
        },

        // Pass the latest saved product version, including after a form save.
        async uploadProductImage(
            productId: string,
            file: File,
            version: number,
            signal?: AbortSignal
        ): Promise<ProductResponse> {
            validateId(productId, "product");
            validateVersion(version);

            if (!file || file.size === 0) {
                throw new ProductApiError("Please select a non-empty image.", 400);
            }
            if (file.size > 5 * 1024 * 1024) {
                throw new ProductApiError("Image size must not exceed 5 MB.", 413);
            }
            if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                throw new ProductApiError("Choose a JPG, PNG or WebP image.", 415);
            }

            const form = new FormData();
            form.append("image", file);
            form.append("__v", String(version));

            return request<ProductResponse>(`/${productId}/image`, {
                method: "PATCH",
                body: form,
                signal,
            });
        },

        async deactivateProduct(productId: string) {
            validateId(productId, "product");
            return request<ProductResponse>(`/${productId}/deactivate`, {
                method: "PATCH",
            });
        },

        async activateProduct(productId: string) {
            validateId(productId, "product");
            return request<ProductResponse>(`/${productId}/activate`, {
                method: "PATCH",
            });
        },
    };
}
