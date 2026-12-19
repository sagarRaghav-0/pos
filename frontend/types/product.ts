// Available food classifications

export type FoodType =
    | "VEG"
    | "NON_VEG"
    | "EGG";

// Product variant returned by backend

export type ProductVariant = {
    _id: string;
    name: string;
    pricePaise: number;
    isActive: boolean;
};

// Complete product returned by backend

export type Product = {
    _id: string;
    businessId: string;
    categoryId: string;

    name: string;
    description: string;
    imageUrl: string;

    foodType: FoodType;

    variants: ProductVariant[];

    preparationTime: number;
    displayOrder: number;

    isActive: boolean;

    createdAt: string;
    updatedAt: string;

    __v: number;
};

// Create product variant input

export type CreateVariantInput = {
    name: string;
    pricePaise: number;
    isActive?: boolean;
};

// Update product variant input

export type UpdateVariantInput = {
    _id?: string;
    name: string;
    pricePaise: number;
    isActive: boolean;
};

// Create product request

export type CreateProductInput = {
    name: string;
    categoryId: string;
    description?: string;

    foodType: FoodType;

    variants: CreateVariantInput[];

    preparationTime?: number;
    displayOrder?: number;
};

// Update product request

export type UpdateProductInput = {
    __v: number;

    name?: string;
    categoryId?: string;
    description?: string;

    foodType?: FoodType;

    variants?: UpdateVariantInput[];

    preparationTime?: number;
    displayOrder?: number;
};

// Product list API response

export type ProductListResponse = {
    success: true;
    count: number;
    data: Product[];
};

// Single product API response

export type ProductResponse = {
    success: true;
    message?: string;
    data: Product;
};

// Product API error response

export type ProductErrorResponse = {
    success?: false;
    message: string;
};

// Product status filter

export type ProductStatusFilter =
    | "all"
    | "active"
    | "inactive";

// Food type filter

export type ProductFoodFilter =
    | "all"
    | FoodType;

// Product form mode

export type ProductFormMode =
    | "create"
    | "edit";

// Product list query options

export type ProductQueryOptions = {
    categoryId?: string;
    includeInactive?: boolean;
    signal?: AbortSignal;
};

// Variant form input state

export type VariantFormInput = {
    _id?: string;
    name: string;
    price: string;
    isActive: boolean;
};

// Product form state

export type ProductFormState = {
    name: string;
    categoryId: string;
    description: string;

    foodType: FoodType;

    variants: VariantFormInput[];

    preparationTime: string;
    displayOrder: string;
};