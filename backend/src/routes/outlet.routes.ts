import { Router } from "express";
import {
    activateOutlet,
    createOutlet,
    deactivateOutlet,
    getOutlets,
    updateOutlet,
} from "../controllers/outlet.controller";
import { requireBusinessAccess } from "../middlewares/business.middleware";

// Keep :outletId from /api/outlets/:outletId/branches.
export const outletRoutes = Router({ mergeParams: true });

outletRoutes.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

outletRoutes.use(requireBusinessAccess("OWNER"));

outletRoutes.get("/", getOutlets);
outletRoutes.post("/", createOutlet);

outletRoutes.patch("/:targetOutletId", updateOutlet);
outletRoutes.patch("/:targetOutletId/activate", activateOutlet);
outletRoutes.patch("/:targetOutletId/deactivate", deactivateOutlet);
