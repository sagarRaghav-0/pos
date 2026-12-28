import type {
    NextFunction,
    Request,
    Response,
} from "express";

import { getAuth } from "@clerk/express";

import { Business } from "../models/Business";
import { Employee } from "../models/Employee";
import { Outlet } from "../models/Outlet";

// Available business roles

export type BusinessRole =
    | "OWNER"
    | "MANAGER"
    | "CASHIER"
    | "KITCHEN";

// Verified business information

export type BusinessAccess = {
    userId: string;
    businessId: string;
    outletId: string;
    role: BusinessRole;
};

// Reusable authorization middleware

export const requireBusinessAccess = (
    ...allowedRoles: BusinessRole[]
) => {

    return async (
        req: Request,
        res: Response,
        next: NextFunction
    ) => {

        try {

            // Step 1: Get authenticated Clerk user

            const { userId } = getAuth(req);

            if (!userId) {
                res.status(401).json({
                    success: false,
                    message: "Unauthorized",
                });

                return;
            }

            // Step 2: Get outlet ID from URL

            const { outletId } = req.params;

            if (
                typeof outletId !== "string" ||
                !/^[a-f0-9]{24}$/i.test(outletId)
            ) {
                res.status(400).json({
                    success: false,
                    message: "Invalid outlet ID",
                });

                return;
            }

            // Step 3: Find active outlet

            const outlet = await Outlet.findOne({
                _id: outletId,
                isActive: true,
            })
                .select("_id businessId")
                .lean();

            if (!outlet) {
                res.status(403).json({
                    success: false,
                    message: "Outlet access denied",
                });

                return;
            }

            // Step 4: Find active business

            const business = await Business.findOne({
                _id: outlet.businessId,
                isActive: true,
            })
                .select("_id ownerId")
                .lean();

            if (!business) {
                res.status(403).json({
                    success: false,
                    message: "Business access denied",
                });

                return;
            }

            // Step 5: Determine user's role

            let role: BusinessRole;

            if (business.ownerId === userId) {

                role = "OWNER";

            } else {

                const employee = await Employee.findOne({
                    clerkUserId: userId, directoryOnly: {$ne:true},
                    businessId: business._id,
                    outletId: outlet._id,
                    isActive: true,
                })
                    .select("role")
                    .lean();

                if (
                    !employee ||
                    !["MANAGER", "CASHIER", "KITCHEN"].includes(
                        employee.role
                    )
                ) {
                    res.status(403).json({
                        success: false,
                        message: "You do not have access to this outlet",
                    });

                    return;
                }

                role = employee.role as BusinessRole;
            }

            // Step 6: Verify role permissions

            if (!allowedRoles.includes(role)) {
                res.status(403).json({
                    success: false,
                    message: "Insufficient permissions",
                });

                return;
            }

            // Step 7: Store verified information

            const access: BusinessAccess = {
                userId,
                businessId: String(business._id),
                outletId: String(outlet._id),
                role,
            };

            res.locals.businessAccess = access;

            // Step 8: Continue to controller

            next();

        } catch (error) {

            console.error(
                "Business authorization error:",
                error
            );

            res.status(500).json({
                success: false,
                message: "Unable to verify business access",
            });
        }
    };
};