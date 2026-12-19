import type { UploadApiResponse } from "cloudinary";
import type { RequestHandler } from "express";
import { randomUUID } from "node:crypto";

import { cloudinary } from "../config/cloudinary";
import { Product } from "../models/Product";

// Validate MongoDB ObjectId
function isValidId(value: unknown): value is string {
    return (
        typeof value === "string" &&
        /^[a-f0-9]{24}$/i.test(value)
    );
}

// Upload optimized image to Cloudinary
function uploadToCloudinary(
    buffer: Buffer,
    businessId: string,
    productId: string
): Promise<UploadApiResponse> {

    return new Promise((resolve, reject) => {

        const stream = cloudinary.uploader.upload_stream(
            {
                resource_type: "image",

                folder: `pizza-cafe/${businessId}/products/${productId}`,

                public_id: randomUUID(),

                format: "webp",

                overwrite: false,
            },

            (error, result) => {

                if (error || !result) {
                    reject(
                        error ?? new Error("Image upload failed.")
                    );
                    return;
                }

                resolve(result);
            }
        );

        stream.on("error", reject);

        stream.end(buffer);
    });
}

// Delete an image belonging to this product
async function deleteFromCloudinary(
    publicId: string,
    businessId: string,
    productId: string
) {
    if (!publicId) return;

    const prefix =
        `pizza-cafe/${businessId}/products/${productId}/`;

    // Prevent deletion outside the product folder
    if (!publicId.startsWith(prefix)) {
        console.error("Image cleanup blocked: invalid path.");
        return;
    }

    try {
        const result = await cloudinary.uploader.destroy(
            publicId,
            {
                resource_type: "image",
                invalidate: true,
            }
        );

        if (
            result.result !== "ok" &&
            result.result !== "not found"
        ) {
            console.error("Image cleanup failed:", publicId);
        }

    } catch {
        console.error("Image cleanup failed:", publicId);
    }
}

// Upload or replace product image
export const updateProductImage: RequestHandler = async (
    req,
    res
) => {

    const access = res.locals.businessAccess;

    // Check authorization
    if (
        !access ||
        access.role !== "OWNER" ||
        !isValidId(access.businessId)
    ) {
        return void res.status(403).json({
            success: false,
            message: "Access denied.",
        });
    }

    const businessId = access.businessId;

    const { productId } = req.params;

    // Validate product ID
    if (!isValidId(productId)) {
        return void res.status(400).json({
            success: false,
            message: "Invalid product ID.",
        });
    }

    // Read optimized image from middleware
    const image = res.locals.productImage;

    if (!Buffer.isBuffer(image) || !image.length) {
        return void res.status(400).json({
            success: false,
            message: "Please upload a valid image.",
        });
    }

    // Multipart form values arrive as strings
    const rawVersion = req.body?.__v;

    if (
        typeof rawVersion !== "string" ||
        !/^\d+$/.test(rawVersion) ||
        !Number.isSafeInteger(Number(rawVersion))
    ) {
        return void res.status(400).json({
            success: false,
            message: "A valid product version is required.",
        });
    }

    const version = Number(rawVersion);

    try {
        // Find product within the authorized business
        const product = await Product.findOne({
            _id: productId,
            businessId,
        })
            .select("_id imagePublicId __v")
            .lean();

        if (!product) {
            return void res.status(404).json({
                success: false,
                message: "Product not found.",
            });
        }

        // Prevent outdated updates
        if (product.__v !== version) {
            return void res.status(409).json({
                success: false,
                message: "Product has changed. Refresh before editing.",
            });
        }

        const previousImageId = product.imagePublicId;

        const normalizedId = String(product._id);

        // Upload new image
        let uploaded: UploadApiResponse;

        try {
            uploaded = await uploadToCloudinary(
                image,
                businessId,
                normalizedId
            );

        } catch (error: unknown) {

            if (error && typeof error === "object") {
                const cloudError = error as {
                    message?: string;
                    http_code?: number;
                    name?: string;
                };

                console.error("Cloudinary Upload Error:", {
                    message: cloudError.message,
                    status: cloudError.http_code,
                    name: cloudError.name,
                });
            } else {
                console.error("Unknown Cloudinary upload error");
            }

            return void res.status(502).json({
                success: false,
                message: "Image upload failed. Please try again.",
            });
        }
        // Save new image details atomically
        const updatedProduct = await Product.findOneAndUpdate(
            {
                _id: product._id,
                businessId,
                __v: version,
            },
            {
                $set: {
                    imageUrl: uploaded.secure_url,
                    imagePublicId: uploaded.public_id,
                },

                $inc: {
                    __v: 1,
                },
            },
            {
                returnDocument: "after",
                runValidators: true,
            }
        );

        // Another request modified the product
        if (!updatedProduct) {

            await deleteFromCloudinary(
                uploaded.public_id,
                businessId,
                normalizedId
            );

            return void res.status(409).json({
                success: false,
                message: "Product has changed. Refresh before editing.",
            });
        }

        // Remove previous image after successful database update
        if (
            previousImageId &&
            previousImageId !== uploaded.public_id
        ) {
            await deleteFromCloudinary(
                previousImageId,
                businessId,
                normalizedId
            );
        }

        res.status(200).json({
            success: true,
            message: "Product image uploaded successfully.",
            data: updatedProduct,
        });

    } catch (error) {

        console.error(
            "Product image update failed:",
            error instanceof Error
                ? error.name
                : "Unknown error"
        );

        res.status(500).json({
            success: false,
            message: "Could not confirm image update. Refresh before retrying.",
        });
    }
};