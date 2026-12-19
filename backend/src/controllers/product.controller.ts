import type {
    Request,
    Response,
} from "express";

import mongoose from "mongoose";

import { Category } from "../models/Category";
import { Product } from "../models/Product";

import type {
    BusinessAccess,
} from "../middlewares/business.middleware";

// Allowed food classifications

const foodTypes = [
    "VEG",
    "NON_VEG",
    "EGG",
] as const;

type FoodType = typeof foodTypes[number];

// Product variant input

type VariantInput = {
    _id?: string;
    name: string;
    pricePaise: number;
    isActive: boolean;
};

// Product input

type ProductInput = {
    name: string;
    categoryId: string;
    description: string;
    foodType: FoodType;
    variants: VariantInput[];
    preparationTime: number;
    displayOrder: number;
};

// Custom request error

class ProductRequestError extends Error {

    constructor(
        message: string,
        public statusCode: number = 400
    ) {
        super(message);
    }
}

// Validate MongoDB ObjectId

function isValidId(value: unknown): value is string {

    return (
        typeof value === "string" &&
        /^[a-f0-9]{24}$/i.test(value)
    );
}

// Validate text fields

function validateText(
    value: unknown,
    fieldName: string,
    min: number,
    max: number
): string {

    if (typeof value !== "string") {
        throw new ProductRequestError(
            `${fieldName} must be text.`
        );
    }

    const text = value.trim();

    if (text.length < min || text.length > max) {
        throw new ProductRequestError(
            `${fieldName} must contain between ${min} and ${max} characters.`
        );
    }

    return text;
}

// Validate non-negative integers

function validateNumber(
    value: unknown,
    fieldName: string
): number {

    if (
        typeof value !== "number" ||
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new ProductRequestError(
            `${fieldName} must be a non-negative whole number.`
        );
    }

    return value;
}

// Validate food classification

function validateFoodType(
    value: unknown
): FoodType {

    if (
        value !== "VEG" &&
        value !== "NON_VEG" &&
        value !== "EGG"
    ) {
        throw new ProductRequestError(
            "Food type must be VEG, NON_VEG or EGG."
        );
    }

    return value;
}

// Validate product variants

function validateVariants(
    value: unknown,
    allowIds = false
): VariantInput[] {

    if (!Array.isArray(value) || value.length === 0) {
        throw new ProductRequestError(
            "At least one product variant is required."
        );
    }

    const names = new Set<string>();

    const ids = new Set<string>();

    return value.map((variant, index) => {

        if (
            !variant ||
            typeof variant !== "object" ||
            Array.isArray(variant)
        ) {
            throw new ProductRequestError(
                `Invalid variant at position ${index + 1}.`
            );
        }

        const name = validateText(
            variant.name,
            "Variant name",
            1,
            50
        );

        const normalizedName = name.toLowerCase();

        if (names.has(normalizedName)) {
            throw new ProductRequestError(
                "Variant names must be unique."
            );
        }

        names.add(normalizedName);

        const pricePaise = validateNumber(
            variant.pricePaise,
            "Variant price"
        );

        if (
            variant.isActive !== undefined &&
            typeof variant.isActive !== "boolean"
        ) {
            throw new ProductRequestError(
                "Variant status must be true or false."
            );
        }

        let variantId: string | undefined;

        const rawId: unknown = variant._id;

        if (rawId !== undefined) {

            if (!allowIds || !isValidId(rawId)) {
                throw new ProductRequestError(
                    "Invalid variant ID."
                );
            }

            const normalizedId = rawId.toLowerCase();

            if (ids.has(normalizedId)) {
                throw new ProductRequestError(
                    "Duplicate variant ID."
                );
            }

            ids.add(normalizedId);

            variantId = normalizedId;
        }
        return {
            ...(variantId && { _id: variantId }),
            name,
            pricePaise,
            isActive: variant.isActive ?? true,
        };
    });
}

// Validate complete product creation input

function getProductInput(
    body: Record<string, unknown>
): ProductInput {

    if (!isValidId(body.categoryId)) {
        throw new ProductRequestError(
            "A valid category ID is required."
        );
    }

    return {

        name: validateText(
            body.name,
            "Product name",
            2,
            100
        ),

        categoryId: body.categoryId,

        description: validateText(
            body.description ?? "",
            "Description",
            0,
            500
        ),

        foodType: validateFoodType(
            body.foodType
        ),

        variants: validateVariants(
            body.variants
        ),

        preparationTime: validateNumber(
            body.preparationTime ?? 0,
            "Preparation time"
        ),

        displayOrder: validateNumber(
            body.displayOrder ?? 0,
            "Display order"
        ),
    };
}

// Verify category ownership and availability

async function verifyCategory(
    categoryId: string,
    businessId: string
) {

    const category = await Category.exists({
        _id: categoryId,
        businessId,
        isActive: true,
    });

    if (!category) {
        throw new ProductRequestError(
            "Category does not exist or is inactive.",
            404
        );
    }
}

// Verify owner permissions

function requireOwner(res: Response): BusinessAccess {

    const access =
        res.locals.businessAccess as BusinessAccess | undefined;

    if (!access || access.role !== "OWNER") {
        throw new ProductRequestError(
            "Only the business owner can manage products.",
            403
        );
    }

    return access;
}

// Centralized error handling

function handleProductError(
    error: unknown,
    res: Response
) {

    // Custom validation and access errors

    if (error instanceof ProductRequestError) {

        res.status(error.statusCode).json({
            success: false,
            message: error.message,
        });

        return;
    }

    // Duplicate product name

    if (
        error instanceof Error &&
        "code" in error &&
        error.code === 11000
    ) {

        res.status(409).json({
            success: false,
            message:
                "A product with this name already exists in this category.",
        });

        return;
    }

    // Mongoose validation errors

    if (error instanceof mongoose.Error.ValidationError) {

        const firstError = Object.values(
            error.errors
        )[0];

        res.status(400).json({
            success: false,
            message:
                firstError?.message ||
                "Invalid product information.",
        });

        return;
    }

    // Concurrent modification

    if (error instanceof mongoose.Error.VersionError) {

        res.status(409).json({
            success: false,
            message:
                "This product was modified by another user. Refresh and try again.",
        });

        return;
    }

    // Unexpected server error

    console.error("Product operation failed:", error);

    res.status(500).json({
        success: false,
        message:
            "Unable to complete the product operation.",
    });
}

// --------------------------------------------------
// CREATE PRODUCT
// --------------------------------------------------

export async function createProduct(
    req: Request,
    res: Response
) {

    try {

        const { businessId } = requireOwner(res);

        const input = getProductInput(
            req.body ?? {}
        );

        // Verify category belongs to the business

        await verifyCategory(
            input.categoryId,
            businessId
        );

        // Create product

        const product = new Product({
            businessId,
            ...input,
        });

        await product.save();

        res.status(201).json({
            success: true,
            message: "Product created successfully.",
            data: product,
        });

    } catch (error) {

        handleProductError(error, res);

    }
}

// --------------------------------------------------
// GET ALL PRODUCTS
// --------------------------------------------------

export async function getProducts(
    req: Request,
    res: Response
) {

    try {

        const access =
            res.locals.businessAccess as BusinessAccess;

        const { businessId, role } = access;

        const includeInactive =
            role === "OWNER" &&
            req.query.includeInactive === "true";

        const categoryId = req.query.categoryId;

        // Validate optional category filter

        if (
            categoryId !== undefined &&
            !isValidId(categoryId)
        ) {
            throw new ProductRequestError(
                "Invalid category ID."
            );
        }

        // Find categories belonging to this business

        const categories = await Category.find({

            businessId,

            ...(categoryId && {
                _id: categoryId,
            }),

            ...(!includeInactive && {
                isActive: true,
            }),

        })
            .select("_id")
            .lean();

        const categoryIds = categories.map(
            (category) => category._id
        );

        // Retrieve business products

        const products = await Product.find({

            businessId,

            categoryId: {
                $in: categoryIds,
            },

            ...(!includeInactive && {
                isActive: true,
                "variants.isActive": true,
            }),

        })
            .sort({
                displayOrder: 1,
                name: 1,
            })
            .lean();

        // Hide inactive variants from regular requests

        const data = includeInactive
            ? products
            : products.map((product) => ({
                ...product,

                variants: product.variants.filter(
                    (variant) => variant.isActive
                ),
            }));

        res.status(200).json({
            success: true,
            count: data.length,
            data,
        });

    } catch (error) {

        handleProductError(error, res);

    }
}

// --------------------------------------------------
// GET SINGLE PRODUCT
// --------------------------------------------------

export async function getProductById(
    req: Request,
    res: Response
) {

    try {

        const { businessId, role } =
            res.locals.businessAccess as BusinessAccess;

        const { productId } = req.params;

        if (!isValidId(productId)) {
            throw new ProductRequestError(
                "Invalid product ID."
            );
        }

        const includeInactive =
            role === "OWNER" &&
            req.query.includeInactive === "true";

        const product = await Product.findOne({

            _id: productId,

            businessId,

            ...(!includeInactive && {
                isActive: true,
                "variants.isActive": true,
            }),

        }).lean();

        if (!product) {
            throw new ProductRequestError(
                "Product not found.",
                404
            );
        }

        // Verify associated category

        const category = await Category.exists({

            _id: product.categoryId,

            businessId,

            ...(!includeInactive && {
                isActive: true,
            }),

        });

        if (!category) {
            throw new ProductRequestError(
                "Product not found.",
                404
            );
        }

        const data = includeInactive
            ? product
            : {
                ...product,

                variants: product.variants.filter(
                    (variant) => variant.isActive
                ),
            };

        res.status(200).json({
            success: true,
            data,
        });

    } catch (error) {

        handleProductError(error, res);

    }
}

// --------------------------------------------------
// UPDATE PRODUCT
// --------------------------------------------------

export async function updateProduct(
    req: Request,
    res: Response
) {

    try {

        const { businessId } = requireOwner(res);

        const { productId } = req.params;

        if (!isValidId(productId)) {
            throw new ProductRequestError(
                "Invalid product ID."
            );
        }

        const body = req.body ?? {};

        // Find product within the verified business

        const product = await Product.findOne({
            _id: productId,
            businessId,
        });

        if (!product) {
            throw new ProductRequestError(
                "Product not found.",
                404
            );
        }

        // Check product version

        if (
            typeof body.__v !== "number" ||
            !Number.isSafeInteger(body.__v)
        ) {
            throw new ProductRequestError(
                "Product version is required."
            );
        }

        if (body.__v !== product.__v) {
            throw new ProductRequestError(
                "Product has changed. Refresh before editing.",
                409
            );
        }

        let hasUpdates = false;

        // Update name

        if (body.name !== undefined) {

            product.name = validateText(
                body.name,
                "Product name",
                2,
                100
            );

            hasUpdates = true;
        }

        // Update description

        if (body.description !== undefined) {

            product.description = validateText(
                body.description,
                "Description",
                0,
                500
            );

            hasUpdates = true;
        }

        // Update category

        if (body.categoryId !== undefined) {

            if (!isValidId(body.categoryId)) {
                throw new ProductRequestError(
                    "Invalid category ID."
                );
            }

            await verifyCategory(
                body.categoryId,
                businessId
            );

            product.categoryId =
                new mongoose.Types.ObjectId(
                    body.categoryId
                );

            hasUpdates = true;
        }

        // Update food type

        if (body.foodType !== undefined) {

            product.foodType = validateFoodType(
                body.foodType
            );

            hasUpdates = true;
        }

        // Update preparation time

        if (body.preparationTime !== undefined) {

            product.preparationTime = validateNumber(
                body.preparationTime,
                "Preparation time"
            );

            hasUpdates = true;
        }

        // Update display order

        if (body.displayOrder !== undefined) {

            product.displayOrder = validateNumber(
                body.displayOrder,
                "Display order"
            );

            hasUpdates = true;
        }

        // Update product variants

        if (body.variants !== undefined) {

            const variants = validateVariants(
                body.variants,
                true
            );

            // Collect existing variant IDs

            const existingIds = new Set(
                product.variants.map(
                    (variant) => String(variant._id)
                )
            );

            const submittedIds = new Set<string>();

            for (const variant of variants) {

                if (variant._id) {

                    // Prevent foreign variant IDs

                    if (!existingIds.has(variant._id)) {
                        throw new ProductRequestError(
                            "Variant does not belong to this product."
                        );
                    }

                    submittedIds.add(variant._id);

                    const existingVariant =
                        product.variants.id(variant._id);

                    if (!existingVariant) {
                        throw new ProductRequestError(
                            "Variant not found."
                        );
                    }

                    existingVariant.name = variant.name;

                    existingVariant.pricePaise =
                        variant.pricePaise;

                    existingVariant.isActive =
                        variant.isActive;

                } else {

                    // Add new variant

                    product.variants.push({

                        name: variant.name,

                        pricePaise: variant.pricePaise,

                        isActive: variant.isActive,

                    });

                }
            }

            // Preserve existing variant references

            for (const existingId of existingIds) {

                if (!submittedIds.has(existingId)) {

                    throw new ProductRequestError(
                        "Existing variants must be retained. Deactivate unwanted variants instead."
                    );

                }
            }

            hasUpdates = true;
        }

        // Prevent empty updates

        if (!hasUpdates) {
            throw new ProductRequestError(
                "No valid product fields provided."
            );
        }

        // Save validated product

        await product.save();

        res.status(200).json({
            success: true,
            message: "Product updated successfully.",
            data: product,
        });

    } catch (error) {

        handleProductError(error, res);

    }
}

// --------------------------------------------------
// COMMON PRODUCT STATUS HANDLER
// --------------------------------------------------

async function changeProductStatus(
    req: Request,
    res: Response,
    isActive: boolean
) {

    try {

        const { businessId } = requireOwner(res);

        const { productId } = req.params;

        if (!isValidId(productId)) {
            throw new ProductRequestError(
                "Invalid product ID."
            );
        }

        const product = await Product.findOne({
            _id: productId,
            businessId,
        });

        if (!product) {
            throw new ProductRequestError(
                "Product not found.",
                404
            );
        }

        // Verify category before activation

        if (isActive) {

            await verifyCategory(
                String(product.categoryId),
                businessId
            );

            // Require an available variant

            const hasActiveVariant =
                product.variants.some(
                    (variant) => variant.isActive
                );

            if (!hasActiveVariant) {
                throw new ProductRequestError(
                    "Activate at least one variant first."
                );
            }
        }

        product.isActive = isActive;

        await product.save();

        res.status(200).json({
            success: true,

            message: isActive
                ? "Product activated successfully."
                : "Product deactivated successfully.",

            data: product,
        });

    } catch (error) {

        handleProductError(error, res);

    }
}

// --------------------------------------------------
// DEACTIVATE PRODUCT
// --------------------------------------------------

export async function deactivateProduct(
    req: Request,
    res: Response
) {

    await changeProductStatus(
        req,
        res,
        false
    );
}

// --------------------------------------------------
// ACTIVATE PRODUCT
// --------------------------------------------------

export async function activateProduct(
    req: Request,
    res: Response
) {

    await changeProductStatus(
        req,
        res,
        true
    );
}