import {Order} from "./saveOrder";
import {staffCode} from "./employees.routes";
import { getAuth } from "@clerk/express";
import { Router } from "express";
import mongoose, { Schema } from "mongoose";

import { Business } from "../models/Business";
import { Employee } from "../models/Employee";
import { Outlet } from "../models/Outlet";

export const onboarding = Router();
onboarding.post("/staff-code",staffCode);

// Prevent duplicate first-time business creation
const Setup = mongoose.model(
    "FirstSetup",
    new Schema({
        _id: {
            type: String,
            required: true,
        },

        businessId: {
            type: Schema.Types.ObjectId,
            required: true,
        },
    })
);

// Check user business and employee access
async function status(
    uid: string,
    session: mongoose.ClientSession | null = null
) {
    const locations: {
        outletId: string;
        business: string;
        outlet: string;
        role: string;
    }[] = [];

    // Find businesses owned by the user
    const owned = await Business.find({
        ownerId: uid,
    })
        .session(session)
        .lean();

    // Find employee assignments
    const staff = await Employee.find({
        clerkUserId: uid, directoryOnly: {$ne:true},
    })
        .session(session)
        .lean();

    // Get outlets belonging to the owner
    for (const b of owned) {
        if (!b.isActive) continue;

        const outlets = await Outlet.find({
            businessId: b._id,
            isActive: true,
        })
            .session(session)
            .lean();

        for (const o of outlets) {
            locations.push({
                outletId: String(o._id),
                business: b.name,
                outlet: o.name,
                role: "OWNER",
            });
        }
    }

    // Get outlets assigned to employees
    for (const e of staff) {
        if (
            !e.isActive ||
            owned.some((b) => b._id.equals(e.businessId))
        ) {
            continue;
        }

        const b = await Business.findOne({
            _id: e.businessId,
            isActive: true,
        })
            .session(session)
            .lean();

        if (!b) continue;

        const o = await Outlet.findOne({
            _id: e.outletId,
            businessId: b._id,
            isActive: true,
        })
            .session(session)
            .lean();

        if (o) {
            locations.push({
                outletId: String(o._id),
                business: b.name,
                outlet: o.name,
                role: e.role,
            });
        }
    }

    const linked =
        owned.length ||
        staff.length ||
        await Setup.exists({
            _id: uid,
        }).session(session);

    return {
        stage: locations.length
            ? "ready"
            : linked
                ? "inactive"
                : "new",

        locations,
    };
}

// Prevent caching of access information
onboarding.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// GET /api/onboarding
onboarding.get("/", async (req, res) => {
    const { userId } = getAuth(req);

    if (!userId) {
        return void res.sendStatus(401);
    }

    try {
        res.json(await status(userId));

    } catch {
        res.status(500).json({
            message: "Could not check access. Try again.",
        });
    }
});

// Validate input
function field(value: unknown, max = 100) {
    if (typeof value !== "string") return "";

    const text = value.trim();

    return text.length <= max ? text : "";
}

// POST /api/onboarding
onboarding.post("/", async (req, res) => {
    const { userId } = getAuth(req);

    if (!userId) {
        return void res.sendStatus(401);
    }

    const body = req.body ?? {};

    const name = field(body.businessName);

    const outlet = {
        name: field(body.outletName),
        address: field(body.address, 250),
        city: field(body.city),
        state: field(body.state),
    };

    if (
        !name ||
        Object.values(outlet).some((value) => !value)
    ) {
        return void res.status(400).json({
            message: "Fill in all five fields within the length limits.",
        });
    }

    try {
        const created = await mongoose.connection.transaction(
            async (session) => {

                const current = await status(userId, session);

                if (current.stage !== "new") {
                    return false;
                }

                const business = new Business({
                    name,
                    ownerId: userId,
                });

                await new Setup({
                    _id: userId,
                    businessId: business._id,
                }).save({ session });

                await business.save({ session });

                await new Outlet({
                    ...outlet,
                    businessId: business._id,
                }).save({ session });

                return true;
            }
        );

        res.status(created ? 201 : 200)
            .json(await status(userId));

    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            error.code === 11000
        ) {
            return void res.status(409).json({
                message: "Setup already submitted. Refresh to check your outlet.",
            });
        }

        res.status(500).json({
            message: "Could not confirm setup. Refresh before retrying.",
        });
    }
});

// Define page viewing permissions
const readers = new Map<string, string[]>([
    ["dashboard", ["OWNER", "MANAGER"]],

    ["pos", ["OWNER", "MANAGER", "CASHIER"]],

    ["kitchen", ["OWNER", "MANAGER", "CASHIER", "KITCHEN"]],

    ["menu", ["OWNER"]],
    ["my-work", ["SERVING", "DELIVERY"]],
]);

// GET /api/onboarding/outlets/:outletId/:area
onboarding.get(
    "/outlets/:outletId/:area",
    async (req, res) => {

        const { userId } = getAuth(req);

        if (!userId) {
            return void res.sendStatus(401);
        }

        const { area, outletId } = req.params;

        const allowed = readers.get(area);

        // Validate area and outlet ID
        if (
            !allowed ||
            !/^[a-f0-9]{24}$/i.test(outletId)
        ) {
            return void res.sendStatus(404);
        }

        try {
            // Find active outlet
            const outlet = await Outlet.findOne({
                _id: outletId,
                isActive: true,
            }).lean();

            if (!outlet) {
                return void res.sendStatus(403);
            }

            // Find active business
            const business = await Business.findOne({
                _id: outlet.businessId,
                isActive: true,
            }).lean();

            if (!business) {
                return void res.sendStatus(403);
            }

            const scope = {
                businessId: business._id,
                outletId: outlet._id,
            };

            // Verify business ownership
            const isOwner = business.ownerId === userId;

            // Only query employees for non-owners
            const employee = isOwner
                ? null
                : await Employee.findOne({
                    ...scope,
                    clerkUserId: userId, directoryOnly: {$ne:true},
                    isActive: true,
                    role: {
                        $in: ["MANAGER", "CASHIER", "KITCHEN", "SERVING", "DELIVERY"],
                    },
                }).lean();

            // Determine verified role
            const role = isOwner
                ? "OWNER"
                : employee?.role;

            // Check page permissions
            if (!role || !allowed.includes(role)) {
                return void res.sendStatus(403);
            }

            if (area === "my-work" && employee) {
                const jobs = role === "DELIVERY" ? await Order.find({
                    businessId: String(business._id), outletId: String(outlet._id),
                    "snapshot.mode": "Home delivery", status: {$ne: "CANCELLED"},
                    "dispatch.id": String(employee._id),
                    "dispatch.stage": {$in: ["Assigned", "Out for delivery"]}
                }).select("dispatch.stage snapshot.name snapshot.address snapshot.phone").lean() : [];
                res.json({outlet:outlet.name, role, name:employee.name, duty:employee.duty || "",
                    jobs:jobs.map(j=>({id:j._id, stage:j.dispatch?.stage, name:j.snapshot.name,
                        phone:j.snapshot.phone,address:j.snapshot.address}))});
                return;
            }
            // Return authorized outlet details
            res.json({
                outletId: String(outlet._id),
                business: business.name,
                outlet: outlet.name,
                city: outlet.city,
                duty: employee?.duty,
                role,
            });

        } catch {
            res.status(500).json({
                message: "Could not verify outlet access.",
            });
        }
    }
);