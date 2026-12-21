import { clerkMiddleware, getAuth } from "@clerk/express";
import cors from "cors";
import "dotenv/config";
import express from "express";
import { connectDB } from "./config/db";
import { requireAuth } from "./middlewares/auth.middleware";
import { addonGroupRoutes } from "./routes/addonGroup.routes";
import { categoryRoutes } from "./routes/category.routes";
import { onboarding } from "./routes/onboarding";
import { outletRoutes } from "./routes/outlet.routes";
import { outletPrices } from "./routes/outletPrices.routes";
import { posRoutes } from "./routes/pos.routes";
import { productRoutes } from "./routes/product.routes";

const app = express();

const PORT = Number(process.env.PORT) || 5000;

const FRONTEND_URL =
    process.env.FRONTEND_URL || "http://localhost:3000";

// CORS configuration
app.use(cors({
    origin: FRONTEND_URL,
}));

// Clerk authentication
app.use(clerkMiddleware({
    authorizedParties: [FRONTEND_URL],
}));

// Parse JSON request bodies
app.use(express.json());

// Public route
app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Pizza Cafe API is running",
    });
});

// Protect all routes under /api
app.use("/api", requireAuth);

// Onboarding routes
app.use("/api/onboarding", onboarding);

// Category routes
app.use(
    "/api/outlets/:outletId/categories",
    categoryRoutes
);

// Product routes
app.use(
    "/api/outlets/:outletId/products",
    productRoutes
);

// Outlet management routes

app.use(
    "/api/outlets/:outletId/branches",
    outletRoutes
);

// Authenticated user information
app.get("/api/me", (req, res) => {
    const { userId } = getAuth(req);

    res.json({
        success: true,
        message: "User authenticated successfully",
        userId,
    });
});


// Batch outlet pricing and availability

app.use(
    "/api/outlets/:outletId/price-summary",
    outletPrices
);

app.use(
    "/api/outlets/:outletId/addon-groups",
    addonGroupRoutes
);


// POS menu routes

app.use(
    "/api/outlets/:outletId/pos",
    posRoutes
);


// Start server
const startServer = async () => {
    try {
        await connectDB();

        app.listen(PORT, "0.0.0.0", () => {
            console.log(
                `Pizza Cafe server running on port ${PORT}`
            );
        });
    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
};

startServer();