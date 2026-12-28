// Available application roles
export type Role =
    | "OWNER"
    | "MANAGER"
    | "CASHIER"
    | "KITCHEN";

// Available application areas
export type Area =
    | "dashboard"
    | "pos"
    | "kitchen"
    | "menu";

// User outlet access
export type LocationAccess = {
    outletId: string;
    business: string;
    outlet: string;
    role: string;
};

// User onboarding status
export type Access = {
    stage: "new" | "ready" | "inactive";
    locations: LocationAccess[];
};

// Page access permissions
export const permissions: Record<Area, readonly Role[]> = {
    dashboard: ["OWNER", "MANAGER"],

    pos: ["OWNER", "MANAGER", "CASHIER"],

    kitchen: ["OWNER", "MANAGER", "CASHIER", "KITCHEN"],

    menu: ["OWNER"],
};

// Validate user role
export function isValidRole(role: string): role is Role {
    return (
        role === "OWNER" ||
        role === "MANAGER" ||
        role === "CASHIER" ||
        role === "KITCHEN"
    );
}

// Check whether a user can access a page
export function canAccess(
    role: string,
    area: Area
): boolean {
    if (!isValidRole(role)) {
        return false;
    }

    return permissions[area].includes(role);
}

// Generate an outlet-specific page URL
export function areaPath(
    area: Area,
    outletId: string
): string {
    if (!/^[a-f0-9]{24}$/i.test(outletId)) {
        return "/access-denied";
    }

    return `/${area}?outlet=${outletId}`;
}

// Determine default page based on role
export function destination(item: LocationAccess): string {
    if (item.role === "SERVING" || item.role === "DELIVERY") {
        return /^[a-f0-9]{24}$/i.test(item.outletId) ? "/my-work?outlet="+item.outletId : "/access-denied";
    }
    const home =
        item.role === "OWNER" || item.role === "MANAGER"
            ? "dashboard"
            : item.role === "CASHIER"
                ? "pos"
                : item.role === "KITCHEN"
                    ? "kitchen"
                    : null;

    if (!home) {
        return "/access-denied";
    }

    return areaPath(home, item.outletId);
}

// Determine where users go after authentication
export function landing(data: Access): string {
    if (data.stage === "new") {
        return "/onboarding";
    }

    if (data.stage !== "ready" || !data.locations.length) {
        return "/access-denied";
    }

    if (data.locations.length > 1) {
        return "/select-outlet";
    }

    return destination(data.locations[0]);
}