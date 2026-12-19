"use client";

import { UserButton, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
    ChefHat,
    ChevronsUpDown,
    LayoutDashboard,
    Pizza,
    ShoppingCart,
    Store,
    UtensilsCrossed,
    X,
    type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

import {
    areaPath,
    canAccess,
    type Area,
} from "@/app/routing";

// Sidebar props

type SidebarProps = {
    business: string;
    outlet: string;
    outletId: string;
    city: string;
    role: string;
    isOpen: boolean;
    onClose: () => void;
};

// Navigation item structure

type NavigationItem = {
    name: string;
    area: Area;
    icon: LucideIcon;
};

// Navigation group structure

type NavigationGroup = {
    group: string;
    items: NavigationItem[];
};

// Application navigation

const navigation: NavigationGroup[] = [
    {
        group: "Overview",
        items: [
            {
                name: "Dashboard",
                area: "dashboard",
                icon: LayoutDashboard,
            },
        ],
    },

    {
        group: "Operations",
        items: [
            {
                name: "POS / Billing",
                area: "pos",
                icon: ShoppingCart,
            },
            {
                name: "Kitchen",
                area: "kitchen",
                icon: ChefHat,
            },
        ],
    },

    {
        group: "Management",
        items: [
            {
                name: "Menu Management",
                area: "menu",
                icon: UtensilsCrossed,
            },
        ],
    },
];

export default function Sidebar({
    business,
    outlet,
    outletId,
    city,
    role,
    isOpen,
    onClose,
}: SidebarProps) {

    const pathname = usePathname();

    const { user } = useUser();

    return (
        <>
            {/* Mobile overlay */}

            {isOpen && (
                <button
                    type="button"
                    aria-label="Close sidebar"
                    onClick={onClose}
                    className="fixed inset-0 z-40 bg-black/50 lg:hidden"
                />
            )}

            {/* Sidebar */}

            <aside
                aria-label="Main sidebar"
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        onClose();
                    }
                }}
                className={cn(
                    "fixed left-0 top-0 z-50",
                    "flex h-dvh w-64 flex-col",
                    "bg-charcoal text-white",
                    "transition-transform duration-300 ease-in-out",
                    "motion-reduce:transition-none",
                    "lg:visible lg:translate-x-0",

                    isOpen
                        ? "visible translate-x-0"
                        : "invisible -translate-x-full"
                )}
            >

                {/* Brand */}

                <div className="flex items-center justify-between px-6 py-7">

                    <div className="flex min-w-0 items-center gap-3">

                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tomato">

                            <Pizza
                                size={25}
                                strokeWidth={2}
                                className="text-white"
                            />

                        </div>

                        <div className="min-w-0">

                            <p className="truncate font-anton text-xl uppercase tracking-wide text-cream">
                                {business}
                            </p>

                            <p className="text-[11px] font-semibold tracking-widest text-white/50">
                                RESTAURANT POS
                            </p>

                        </div>

                    </div>

                    <button
                        type="button"
                        aria-label="Close sidebar"
                        onClick={onClose}
                        className="cursor-pointer rounded-lg p-1 hover:bg-charcoal-light lg:hidden"
                    >
                        <X size={22} />
                    </button>

                </div>

                {/* Outlet selection */}

                <div className="px-4">

                    <Link
                        href="/select-outlet"
                        onClick={onClose}
                        className="
                            flex items-center gap-3
                            rounded-button
                            border border-white/10
                            bg-charcoal-light
                            px-3 py-3
                            transition-colors
                            hover:border-white/25
                        "
                    >

                        <Store
                            size={20}
                            className="shrink-0 text-golden"
                        />

                        <div className="min-w-0 flex-1">

                            <p className="truncate text-sm font-bold text-white">
                                {outlet}
                            </p>

                            <p className="truncate text-xs capitalize text-white/60">
                                {city}
                            </p>

                        </div>

                        <ChevronsUpDown
                            size={17}
                            className="shrink-0 text-white/50"
                        />

                    </Link>

                </div>

                {/* Navigation */}

                <nav
                    aria-label="Main navigation"
                    className="mt-8 flex-1 space-y-7 overflow-y-auto px-4 pb-6"
                >

                    {navigation.map((section) => {

                        // Filter navigation items by role

                        const visibleItems = section.items.filter(
                            (item) => canAccess(role, item.area)
                        );

                        // Hide empty navigation groups

                        if (visibleItems.length === 0) {
                            return null;
                        }

                        return (
                            <div key={section.group}>

                                {/* Group heading */}

                                <p
                                    className="
                                        mb-3 px-3
                                        text-[11px]
                                        font-bold uppercase
                                        tracking-[0.15em]
                                        text-white/45
                                    "
                                >
                                    {section.group}
                                </p>

                                {/* Navigation items */}

                                <div className="space-y-1">

                                    {visibleItems.map((item) => {

                                        const Icon = item.icon;

                                        const href = areaPath(
                                            item.area,
                                            outletId
                                        );

                                        const isActive =
                                            pathname === `/${item.area}`;

                                        return (
                                            <Link
                                                key={item.area}
                                                href={href}
                                                onClick={onClose}
                                                aria-current={
                                                    isActive
                                                        ? "page"
                                                        : undefined
                                                }
                                                className={cn(
                                                    "flex items-center gap-3",
                                                    "rounded-button px-4 py-3",
                                                    "text-sm font-bold",
                                                    "transition-colors duration-200",

                                                    isActive
                                                        ? "bg-tomato text-white shadow-button"
                                                        : "text-white/75 hover:bg-charcoal-light hover:text-white"
                                                )}
                                            >

                                                <Icon
                                                    size={20}
                                                    strokeWidth={2}
                                                    className="shrink-0"
                                                />

                                                <span>
                                                    {item.name}
                                                </span>

                                            </Link>
                                        );
                                    })}

                                </div>

                            </div>
                        );
                    })}

                </nav>

                {/* User profile */}

                <div className="mt-auto border-t border-white/10 p-5">

                    <div className="flex items-center gap-3">

                        <UserButton />

                        <div className="min-w-0">

                            <p className="truncate text-sm font-bold text-white">
                                {user?.fullName || user?.firstName || "User"}
                            </p>

                            <p className="text-xs capitalize text-white/50">
                                {role.toLowerCase()}
                            </p>

                        </div>

                    </div>

                </div>

            </aside>
        </>
    );
}