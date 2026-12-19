import "dotenv/config";

import { v2 as cloudinary } from "cloudinary";

// Retrieve Cloudinary credentials

const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

const apiKey = process.env.CLOUDINARY_API_KEY;

const apiSecret = process.env.CLOUDINARY_API_SECRET;

// Validate environment variables

if (
    !cloudName?.trim() ||
    !apiKey?.trim() ||
    !apiSecret?.trim()
) {
    throw new Error(
        "Missing Cloudinary environment variables."
    );
}

// Configure Cloudinary

cloudinary.config({
    cloud_name: cloudName.trim(),
    api_key: apiKey.trim(),
    api_secret: apiSecret.trim(),
    secure: true,
});

// Export configured instance

export { cloudinary };
