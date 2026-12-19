import type { Request, Response } from "express";
import mongoose from "mongoose";

import { Category } from "../models/Category";

import type {
    BusinessAccess,
} from "../middlewares/business.middleware";

// Shared error handler

function handleCategoryError(
    error: unknown,
    res: Response
) {
    if (
        error instanceof Error &&
        "code" in error &&
        error.code === 11000
    ) {
        res.status(409).json({
            success: false,
            message: "Category name already exists",
        });

        return;
    }

    if (error instanceof mongoose.Error.ValidationError) {
        res.status(400).json({
            success: false,
            message: error.message,
        });

        return;
    }

    console.error("Category controller error:", error);

    res.status(500).json({
        success: false,
        message: "Something went wrong",
    });
}

// Validate category ID

function isValidCategoryId(id: unknown): id is string {
    return (
        typeof id === "string" &&
        /^[a-f0-9]{24}$/i.test(id)
    );
}

// Validate category input

function getCategoryInput(body: unknown) {

    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
    ) {
        return null;
    }

    const input = body as Record<string, unknown>;

    const fields: {
        name?: string;
        description?: string;
        displayOrder?: number;
    } = {};

    if (input.name !== undefined) {

        if (typeof input.name !== "string") {
            return null;
        }

        fields.name = input.name.trim();
    }

    if (input.description !== undefined) {

        if (typeof input.description !== "string") {
            return null;
        }

        fields.description = input.description.trim();
    }

    if (input.displayOrder !== undefined) {

        if (
            typeof input.displayOrder !== "number" ||
            !Number.isSafeInteger(input.displayOrder) ||
            input.displayOrder < 0
        ) {
            return null;
        }

        fields.displayOrder = input.displayOrder;
    }

    return fields;
}

// ===================================
// CREATE CATEGORY
// ===================================

export const createCategory = async (
    req: Request,
    res: Response
) => {

    try {

        const { businessId, role } =
            res.locals.businessAccess as BusinessAccess;

        if (role !== "OWNER") {
            res.status(403).json({
                success: false,
                message: "Only owners can create categories",
            });

            return;
        }

        const input = getCategoryInput(req.body);

        if (!input || !input.name) {
            res.status(400).json({
                success: false,
                message: "Valid category details are required",
            });

            return;
        }

        const category = await Category.create({
            businessId,
            name: input.name,
            description: input.description,
            displayOrder: input.displayOrder,
        });

        res.status(201).json({
            success: true,
            message: "Category created successfully",
            data: category,
        });

    } catch (error) {
        handleCategoryError(error, res);
    }
};

// ===================================
// GET ALL CATEGORIES
// ===================================

export const getCategories = async (
    req: Request,
    res: Response
) => {

    try {

        const { businessId, role } =
            res.locals.businessAccess as BusinessAccess;

        const includeInactive =
            role === "OWNER" &&
            req.query.includeInactive === "true";

        const categories = await Category.find({
            businessId,

            ...(!includeInactive && {
                isActive: true,
            }),
        })
            .sort({
                displayOrder: 1,
                name: 1,
            })
            .lean();

        res.status(200).json({
            success: true,
            count: categories.length,
            data: categories,
        });

    } catch (error) {
        handleCategoryError(error, res);
    }
};

// ===================================
// UPDATE CATEGORY
// ===================================

export const updateCategory = async (
    req: Request,
    res: Response
) => {

    try {

        const { businessId, role } =
            res.locals.businessAccess as BusinessAccess;

        if (role !== "OWNER") {
            res.status(403).json({
                success: false,
                message: "Only owners can update categories",
            });

            return;
        }

        const { categoryId } = req.params;

        if (!isValidCategoryId(categoryId)) {
            res.status(400).json({
                success: false,
                message: "Invalid category ID",
            });

            return;
        }

        const updates = getCategoryInput(req.body);

        if (!updates || Object.keys(updates).length === 0) {
            res.status(400).json({
                success: false,
                message: "Valid update fields are required",
            });

            return;
        }

        const category = await Category.findOneAndUpdate(
            {
                _id: categoryId,
                businessId,
            },
            {
                $set: updates,
            },
            {
                returnDocument: "after",
                runValidators: true,
            }
        );

        if (!category) {
            res.status(404).json({
                success: false,
                message: "Category not found",
            });

            return;
        }

        res.status(200).json({
            success: true,
            message: "Category updated successfully",
            data: category,
        });

    } catch (error) {
        handleCategoryError(error, res);
    }
};

// ===================================
// CHANGE CATEGORY STATUS
// ===================================

const changeCategoryStatus = async (
    req: Request,
    res: Response,
    isActive: boolean
) => {

    try {

        const { businessId, role } =
            res.locals.businessAccess as BusinessAccess;

        if (role !== "OWNER") {
            res.status(403).json({
                success: false,
                message: "Only owners can change category status",
            });

            return;
        }

        const { categoryId } = req.params;

        if (!isValidCategoryId(categoryId)) {
            res.status(400).json({
                success: false,
                message: "Invalid category ID",
            });

            return;
        }

        const category = await Category.findOneAndUpdate(
            {
                _id: categoryId,
                businessId,
            },
            {
                $set: { isActive },
            },
            {
                returnDocument: "after",
                runValidators: true,
            }
        );

        if (!category) {
            res.status(404).json({
                success: false,
                message: "Category not found",
            });

            return;
        }

        res.status(200).json({
            success: true,
            message: isActive
                ? "Category activated successfully"
                : "Category deactivated successfully",
            data: category,
        });

    } catch (error) {
        handleCategoryError(error, res);
    }
};

// ===================================
// DEACTIVATE CATEGORY
// ===================================

export const deactivateCategory = async (
    req: Request,
    res: Response
) => {
    await changeCategoryStatus(req, res, false);
};

// ===================================
// ACTIVATE CATEGORY
// ===================================

export const activateCategory = async (
    req: Request,
    res: Response
) => {
    await changeCategoryStatus(req, res, true);
};