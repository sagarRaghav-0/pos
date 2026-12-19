import { getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";

export const requireAuth = (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const { isAuthenticated, userId } = getAuth(req);

    if (!isAuthenticated || !userId) {
        res.status(401).json({
            success: false,
            message: "Unauthorized",
        });
        return;
    }

    next();
};