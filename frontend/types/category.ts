// Category document returned by MongoDB API

export type Category = {
    _id: string;
    businessId: string;
    name: string;
    description: string;
    displayOrder: number;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
};

// Create category request

export type CreateCategoryInput = {
    name: string;
    description?: string;
    displayOrder?: number;
};

// Update category request

export type UpdateCategoryInput =
    Partial<CreateCategoryInput>;

// Category list API response

export type CategoryListResponse = {
    success: true;
    count: number;
    data: Category[];
};

// Single category API response

export type CategoryResponse = {
    success: true;
    message: string;
    data: Category;
};

// API error response

export type CategoryErrorResponse = {
    success?: false;
    message: string;
};

// Category status filter

export type CategoryFilter =
    | "all"
    | "active"
    | "inactive";

// Category form mode

export type CategoryFormMode =
    | "create"
    | "edit";