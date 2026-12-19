import type {
    CategoryListResponse,
    CategoryResponse,
    CreateCategoryInput,
    UpdateCategoryInput,
} from "@/types/category";

// Clerk token getter type

type GetToken = () => Promise<string | null>;

// API request options

type RequestOptions = {
    method?: "GET" | "POST" | "PATCH";
    body?: CreateCategoryInput | UpdateCategoryInput;
    signal?: AbortSignal;
};

// Create category API service

export function categoryApi(
    outletId: string,
    getToken: GetToken
) {

    const baseURL = process.env.NEXT_PUBLIC_API_URL;

    // Shared API request function

    async function request<T>(
        endpoint: string,
        options: RequestOptions = {}
    ): Promise<T> {

        // Validate API URL

        if (!baseURL) {
            throw new Error("API URL is missing.");
        }

        // Validate outlet ID

        if (!/^[a-f0-9]{24}$/i.test(outletId)) {
            throw new Error("Invalid outlet ID.");
        }

        // Retrieve authentication token

        const token = await getToken();

        if (!token) {
            throw new Error("Please sign in again.");
        }

        // Generate request URL

        const url =
            `${baseURL}/api/outlets/${outletId}/categories${endpoint}`;

        // Send API request

        const response = await fetch(url, {
            method: options.method ?? "GET",

            headers: {
                Authorization: `Bearer ${token}`,

                ...(options.body && {
                    "Content-Type": "application/json",
                }),
            },

            body: options.body
                ? JSON.stringify(options.body)
                : undefined,

            cache: "no-store",

            signal: options.signal,
        });

        // Handle expired authentication

        if (response.status === 401) {
            throw new Error(
                "Your session has expired. Please sign in again."
            );
        }

        // Handle insufficient permissions

        if (response.status === 403) {
            throw new Error(
                "You do not have permission to perform this action."
            );
        }

        // Handle JSON and non-JSON responses

        const contentType =
            response.headers.get("content-type");

        if (!contentType?.includes("application/json")) {
            throw new Error(
                `Unexpected server response (${response.status}).`
            );
        }

        const data = await response.json();

        // Handle backend errors

        if (!response.ok || data?.success !== true) {
            throw new Error(
                data?.message || "Something went wrong."
            );
        }

        return data as T;
    }

    // Validate category ID

    function validateCategoryId(categoryId: string) {
        if (!/^[a-f0-9]{24}$/i.test(categoryId)) {
            throw new Error("Invalid category ID.");
        }
    }

    return {

        // GET: Fetch categories

        getCategories(
            includeInactive = false,
            signal?: AbortSignal
        ) {
            const query = includeInactive
                ? "?includeInactive=true"
                : "";

            return request<CategoryListResponse>(query, {
                signal,
            });
        },

        // POST: Create category

        createCategory(input: CreateCategoryInput) {
            return request<CategoryResponse>("", {
                method: "POST",
                body: input,
            });
        },

        // PATCH: Update category

        async updateCategory(
            categoryId: string,
            input: UpdateCategoryInput
        ) {
            validateCategoryId(categoryId);

            return request<CategoryResponse>(
                `/${categoryId}`,
                {
                    method: "PATCH",
                    body: input,
                }
            );
        },

        // PATCH: Deactivate category

        async deactivateCategory(categoryId: string) {
            validateCategoryId(categoryId);

            return request<CategoryResponse>(
                `/${categoryId}/deactivate`,
                {
                    method: "PATCH",
                }
            );
        },

        // PATCH: Activate category

        async activateCategory(categoryId: string) {
            validateCategoryId(categoryId);

            return request<CategoryResponse>(
                `/${categoryId}/activate`,
                {
                    method: "PATCH",
                }
            );
        },
    };
}