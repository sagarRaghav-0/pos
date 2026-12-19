import { Router } from "express";

import {
    activateCategory,
    createCategory,
    deactivateCategory,
    getCategories,
    updateCategory,
} from "../controllers/category.controller";

import {
    requireBusinessAccess,
} from "../middlewares/business.middleware";

export const categoryRoutes = Router({
    mergeParams: true,
});

// Prevent caching of business-specific data
categoryRoutes.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// Permission middleware
const ownerOnly = requireBusinessAccess("OWNER");

const canViewCategories = requireBusinessAccess(
    "OWNER",
    "MANAGER",
    "CASHIER",
    "KITCHEN"
);

// Get categories
categoryRoutes.get(
    "/",
    canViewCategories,
    getCategories
);

// Create category
categoryRoutes.post(
    "/",
    ownerOnly,
    createCategory
);

// Update category
categoryRoutes.patch(
    "/:categoryId",
    ownerOnly,
    updateCategory
);

// Deactivate category
categoryRoutes.patch(
    "/:categoryId/deactivate",
    ownerOnly,
    deactivateCategory
);

// Activate category
categoryRoutes.patch(
    "/:categoryId/activate",
    ownerOnly,
    activateCategory
);