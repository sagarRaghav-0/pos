import { type RequestHandler } from "express";
import multer from "multer";
import sharp from "sharp";

// Maximum upload size — 5 MB
const MAX_FILE_SIZE = 5 * 1024 * 1024;

// Maximum decoded image size — 25 megapixels
const MAX_PIXELS = 25_000_000;

// Allowed image formats
const allowedFormats = new Map([
    ["image/jpeg", "jpeg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
]);

// Configure Multer
const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: MAX_FILE_SIZE,
        files: 1,
        fields: 1,
        fieldSize: 1024,
        parts: 3,
    },
});

// Receive a single image
const singleImage = upload.single("image");

// Upload and optimize product image
export const uploadProductImage: RequestHandler = (
    req,
    res,
    next
) => {
    singleImage(req, res, async (error: unknown) => {

        // Handle Multer errors
        if (error instanceof multer.MulterError) {

            if (error.code === "LIMIT_FILE_SIZE") {
                return void res.status(413).json({
                    success: false,
                    message: "Image size must not exceed 5 MB.",
                });
            }

            if (
                error.code === "LIMIT_FILE_COUNT" ||
                error.code === "LIMIT_UNEXPECTED_FILE"
            ) {
                return void res.status(400).json({
                    success: false,
                    message: "Upload only one image using the image field.",
                });
            }

            return void res.status(400).json({
                success: false,
                message: "Invalid upload request.",
            });
        }

        // Handle malformed upload requests
        if (error) {
            return void res.status(400).json({
                success: false,
                message: "Could not process the uploaded file.",
            });
        }

        // Check whether an image was provided
        const file = req.file;

        if (!file || !file.buffer.length) {
            return void res.status(400).json({
                success: false,
                message: "Please select an image.",
            });
        }

        // Validate declared MIME type
        const expectedFormat = allowedFormats.get(
            file.mimetype
        );

        if (!expectedFormat) {
            return void res.status(415).json({
                success: false,
                message: "Only JPG, JPEG, PNG and WebP images are allowed.",
            });
        }

        try {
            // Read the actual image contents
            const image = sharp(file.buffer, {
                limitInputPixels: MAX_PIXELS,
                failOn: "warning",
            });

            const metadata = await image.metadata();

            // Validate actual image format
            if (metadata.format !== expectedFormat) {
                return void res.status(415).json({
                    success: false,
                    message: "Image content does not match its file type.",
                });
            }

            // Reject animated images
            if ((metadata.pages ?? 1) > 1) {
                return void res.status(415).json({
                    success: false,
                    message: "Animated images are not supported.",
                });
            }

            // Resize and compress
            const optimizedImage = await image
                .rotate()
                .resize(960, 600, {
                    fit: "cover",
                    position: "centre",
                })
                .webp({
                    quality: 82,
                })
                .toBuffer();

            // Pass optimized image to the controller
            res.locals.productImage = optimizedImage;

        } catch {
            return void res.status(400).json({
                success: false,
                message: "Invalid, corrupted or oversized image.",
            });
        }

        // Continue to the next middleware or controller
        next();
    });
};