import {
    CircleCheck,
    Package,
    TriangleAlert,
} from "lucide-react";

import { cn } from "@/lib/utils";

type Ingredient = {
    id: number;
    name: string;
    quantity: number;
    minimumStock: number;
    unit: "kg" | "L" | "pcs";
};

// Temporary sample inventory

const ingredients: Ingredient[] = [
    {
        id: 1,
        name: "Mozzarella Cheese",
        quantity: 2,
        minimumStock: 5,
        unit: "kg",
    },
    {
        id: 2,
        name: "Pizza Dough",
        quantity: 8,
        minimumStock: 25,
        unit: "pcs",
    },
    {
        id: 3,
        name: "Pizza Sauce",
        quantity: 0,
        minimumStock: 3,
        unit: "L",
    },
    {
        id: 4,
        name: "Capsicum",
        quantity: 1,
        minimumStock: 3,
        unit: "kg",
    },
    {
        id: 5,
        name: "Onion",
        quantity: 12,
        minimumStock: 5,
        unit: "kg",
    },
    {
        id: 6,
        name: "Tomato",
        quantity: 10,
        minimumStock: 4,
        unit: "kg",
    },
];

export default function LowStockAlerts() {

    // Filter ingredients requiring attention

    const lowStockItems = ingredients
        .filter((item) => item.quantity <= item.minimumStock)
        .sort(
            (a, b) =>
                a.quantity / a.minimumStock -
                b.quantity / b.minimumStock
        );

    // Count completely unavailable ingredients

    const outOfStockCount = lowStockItems.filter(
        (item) => item.quantity <= 0
    ).length;

    return (
        <section
            className="
                min-w-0
                rounded-card
                border border-border
                bg-white
                shadow-card
            "
        >

            {/* Section Header */}

            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">

                <div className="flex items-center gap-4">

                    <div
                        className={cn(
                            "rounded-button p-3",
                            lowStockItems.length > 0
                                ? "bg-golden-light text-amber-700"
                                : "bg-basil-light text-basil"
                        )}
                    >

                        {lowStockItems.length > 0 ? (
                            <TriangleAlert size={23} />
                        ) : (
                            <CircleCheck size={23} />
                        )}

                    </div>

                    <div>

                        <h2 className="font-anton text-2xl text-charcoal">
                            Low Stock Alerts
                        </h2>

                        <p className="mt-1 text-sm font-semibold text-muted">
                            Ingredients requiring attention
                        </p>

                    </div>

                </div>

                {/* Alert Count */}

                {lowStockItems.length > 0 && (

                    <div className="flex flex-wrap items-center gap-3">

                        {outOfStockCount > 0 && (

                            <span
                                className="
                                    rounded-full
                                    bg-tomato-light
                                    px-3 py-1.5
                                    text-xs font-bold
                                    text-tomato
                                "
                            >
                                {outOfStockCount} Out of Stock
                            </span>

                        )}

                        <span
                            className="
                                rounded-full
                                bg-golden-light
                                px-3 py-1.5
                                text-xs font-bold
                                text-amber-800
                            "
                        >
                            {lowStockItems.length - outOfStockCount} Low Stock
                        </span>

                    </div>

                )}

            </div>

            {/* Inventory Table */}

            {lowStockItems.length > 0 ? (

                <div className="overflow-x-auto">

                    <table className="w-full min-w-[650px] text-left">

                        <thead>

                            <tr
                                className="
                                    border-y border-border
                                    bg-cream
                                    text-xs font-bold
                                    uppercase tracking-wide
                                    text-muted
                                "
                            >

                                <th scope="col" className="px-6 py-4">
                                    Ingredient
                                </th>

                                <th scope="col" className="px-6 py-4">
                                    Available Stock
                                </th>

                                <th scope="col" className="px-6 py-4">
                                    Minimum Stock
                                </th>

                                <th scope="col" className="px-6 py-4">
                                    Shortfall
                                </th>

                                <th scope="col" className="px-6 py-4">
                                    Status
                                </th>

                            </tr>

                        </thead>

                        <tbody className="divide-y divide-border">

                            {lowStockItems.map((item) => {

                                const isOutOfStock =
                                    item.quantity <= 0;

                                const shortfall =
                                    item.minimumStock - item.quantity;

                                return (

                                    <tr
                                        key={item.id}
                                        className="
                                            transition-colors
                                            duration-200
                                            hover:bg-cream/60
                                        "
                                    >

                                        {/* Ingredient Name */}

                                        <td className="px-6 py-5">

                                            <div className="flex items-center gap-3">

                                                <div
                                                    className={cn(
                                                        "rounded-lg p-2",

                                                        isOutOfStock
                                                            ? "bg-tomato-light text-tomato"
                                                            : "bg-golden-light text-amber-700"
                                                    )}
                                                >

                                                    <Package size={18} />

                                                </div>

                                                <span className="text-sm font-bold text-charcoal">
                                                    {item.name}
                                                </span>

                                            </div>

                                        </td>

                                        {/* Available Stock */}

                                        <td className="px-6 py-5">

                                            <span
                                                className={cn(
                                                    "font-outfit text-sm",

                                                    isOutOfStock
                                                        ? "text-tomato"
                                                        : "text-amber-700"
                                                )}
                                            >
                                                {item.quantity} {item.unit}
                                            </span>

                                        </td>

                                        {/* Minimum Stock */}

                                        <td className="px-6 py-5">

                                            <span className="text-sm font-semibold text-charcoal">
                                                {item.minimumStock} {item.unit}
                                            </span>

                                        </td>

                                        {/* Shortfall */}

                                        <td className="px-6 py-5">

                                            <span className="text-sm font-bold text-charcoal">
                                                {shortfall} {item.unit}
                                            </span>

                                        </td>

                                        {/* Stock Status */}

                                        <td className="px-6 py-5">

                                            <span
                                                className={cn(
                                                    "inline-flex items-center gap-2",
                                                    "whitespace-nowrap",
                                                    "rounded-full px-3 py-1",
                                                    "text-xs font-bold",

                                                    isOutOfStock
                                                        ? "bg-tomato-light text-tomato"
                                                        : "bg-golden-light text-amber-800"
                                                )}
                                            >

                                                <span className="h-1.5 w-1.5 rounded-full bg-current" />

                                                {isOutOfStock
                                                    ? "Out of Stock"
                                                    : "Low Stock"}

                                            </span>

                                        </td>

                                    </tr>
                                );
                            })}

                        </tbody>

                    </table>

                </div>

            ) : (

                /* All Stock Available */

                <div className="flex flex-col items-center justify-center gap-3 py-12">

                    <CircleCheck
                        size={40}
                        className="text-basil"
                    />

                    <p className="font-bold text-charcoal">
                        All ingredients are sufficiently stocked
                    </p>

                    <p className="text-sm text-muted">
                        No restocking required at the moment.
                    </p>

                </div>

            )}

        </section>
    );
}