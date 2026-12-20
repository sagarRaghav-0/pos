import { Router } from "express";
import { getGroupProducts, updateGroupProducts } from "../controllers/addonAssignment.controller";
import {
    activateAddonGroup,
    createAddonGroup,
    deactivateAddonGroup,
    getAddonGroupById,
    getAddonGroups,
    updateAddonGroup,
} from "../controllers/addonGroup.controller";
import { getOutletAddonSettings, updateOutletAddonSettings } from "../controllers/outletAddon.controller";
import { requireBusinessAccess } from "../middlewares/business.middleware";

// Mount at /api/outlets/:outletId/addon-groups after Clerk authentication.
export const addonGroupRoutes = Router({ mergeParams: true });

addonGroupRoutes.use(requireBusinessAccess("OWNER"));

addonGroupRoutes.get("/", getAddonGroups);
addonGroupRoutes.post("/", createAddonGroup);
addonGroupRoutes.get("/:addonGroupId", getAddonGroupById);
addonGroupRoutes.patch("/:addonGroupId", updateAddonGroup);
addonGroupRoutes.patch("/:addonGroupId/activate", activateAddonGroup);
addonGroupRoutes.patch("/:addonGroupId/deactivate", deactivateAddonGroup);

addonGroupRoutes.get("/:addonGroupId/products", getGroupProducts);
addonGroupRoutes.patch("/:addonGroupId/products", updateGroupProducts);

addonGroupRoutes.get("/:addonGroupId/outlet-settings", getOutletAddonSettings);
addonGroupRoutes.put("/:addonGroupId/outlet-settings", updateOutletAddonSettings);


