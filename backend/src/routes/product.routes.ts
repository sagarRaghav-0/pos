import { Router } from "express";
import {
    getOutletProductSettings,
    updateOutletProductSettings,
} from "../controllers/outletProduct.controller";
import {
    activateProduct,
    createProduct,
    deactivateProduct,
    getProductById,
    getProducts,
    updateProduct,
} from "../controllers/product.controller";
import { updateProductImage } from "../controllers/productImage.controller";
import { uploadProductImage } from "../middlewares/upload.middleware";

import {
    requireBusinessAccess,
} from "../middlewares/business.middleware";

// Create product router

export const productRoutes = Router({
    mergeParams: true,
});

// Prevent caching of business-specific data

productRoutes.use((_req, res, next) => {

    res.set("Cache-Control", "no-store");

    next();
});

// Owner-only permissions

const ownerOnly = requireBusinessAccess(
    "OWNER"
);

// Product viewing permissions

const canViewProducts = requireBusinessAccess(
    "OWNER",
    "MANAGER",
    "CASHIER",
    "KITCHEN"
);

// GET all products

productRoutes.get(
    "/",
    canViewProducts,
    getProducts
);

// GET single product

productRoutes.get(
    "/:productId",
    canViewProducts,
    getProductById
);

// POST create product

productRoutes.post(
    "/",
    ownerOnly,
    createProduct
);

// PATCH update product

productRoutes.patch(
    "/:productId",
    ownerOnly,
    updateProduct
);

// PATCH deactivate product

productRoutes.patch(
    "/:productId/deactivate",
    ownerOnly,
    deactivateProduct
);

// PATCH activate product

productRoutes.patch(
    "/:productId/activate",
    ownerOnly,
    activateProduct
);


// Upload or replace product image
productRoutes.patch(
    "/:productId/image",
    ownerOnly,
    uploadProductImage,
    updateProductImage
);

// ------------------------------------------
// OUTLET-SPECIFIC PRODUCT SETTINGS
// ------------------------------------------

// Get outlet pricing and availability

productRoutes.get(
    "/:productId/outlet-settings",
    ownerOnly,
    getOutletProductSettings
);

// Create or replace outlet settings

productRoutes.put(
    "/:productId/outlet-settings",
    ownerOnly,
    updateOutletProductSettings
);