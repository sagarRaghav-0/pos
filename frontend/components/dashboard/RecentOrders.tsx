import { cn } from "@/lib/utils";

import {
    Bike,
    ClipboardList,
    ShoppingBag,
    Utensils,
} from "lucide-react";

type OrderStatus =
    | "Pending"
    | "Preparing"
    | "Ready"
    | "Completed"
    | "Cancelled";

type OrderType =
    | "Dine-in"
    | "Takeaway"
    | "Delivery";

type Order = {
    id: string;
    type: OrderType;
    amount: number;
    status: OrderStatus;
    time: string;
};

// Temporary sample data

const orders: Order[] = [
    {
        id: "#1048",
        type: "Dine-in",
        amount: 549,
        status: "Preparing",
        time: "4:20 PM",
    },
    {
        id: "#1047",
        type: "Takeaway",
        amount: 299,
        status: "Ready",
        time: "4:15 PM",
    },
    {
        id: "#1046",
        type: "Delivery",
        amount: 699,
        status: "Pending",
        time: "4:10 PM",
    },
    {
        id: "#1045",
        type: "Dine-in",
        amount: 449,
        status: "Completed",
        time: "4:05 PM",
    },
    {
        id: "#1044",
        type: "Takeaway",
        amount: 199,
        status: "Cancelled",
        time: "3:58 PM",
    },
    {
        id: "#1043",
        type: "Delivery",
        amount: 899,
        status: "Completed",
        time: "3:45 PM",
    },
];

// Status color configuration

const statusStyles: Record<OrderStatus, string> = {
    Pending: "bg-orange-100 text-orange-700",

    Preparing: "bg-golden-light text-amber-800",

    Ready: "bg-basil-light text-basil",

    Completed: "bg-stone-100 text-charcoal",

    Cancelled: "bg-tomato-light text-tomato",
};

// Order type icons

const orderIcons = {
    "Dine-in": Utensils,
    Takeaway: ShoppingBag,
    Delivery: Bike,
};

export default function RecentOrders() {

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

            <div className="flex items-center justify-between p-5 sm:p-6">

                <div>

                    <h2 className="font-anton text-2xl text-charcoal">
                        Recent Orders
                    </h2>

                    <p className="mt-1 text-sm font-semibold text-muted">
                        Latest orders from your outlet
                    </p>

                </div>

                <div className="rounded-button bg-tomato-light p-3">

                    <ClipboardList
                        size={22}
                        className="text-tomato"
                    />

                </div>

            </div>

            {/* Orders Table */}

            {orders.length > 0 ? (

                <div className="overflow-x-auto">

                    <table className="w-full min-w-[580px] text-left">

                        {/* Table Header */}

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
                                    Order ID
                                </th>

                                <th scope="col" className="px-4 py-4">
                                    Type
                                </th>

                                <th scope="col" className="px-4 py-4">
                                    Amount
                                </th>

                                <th scope="col" className="px-4 py-4">
                                    Status
                                </th>

                                <th
                                    scope="col"
                                    className="px-6 py-4 text-right"
                                >
                                    Time
                                </th>

                            </tr>

                        </thead>

                        {/* Table Body */}

                        <tbody className="divide-y divide-border">

                            {orders.map((order) => {

                                const Icon = orderIcons[order.type];

                                return (

                                    <tr
                                        key={order.id}
                                        className="
                                            transition-colors
                                            duration-200
                                            hover:bg-cream/60
                                        "
                                    >

                                        {/* Order ID */}

                                        <td className="px-6 py-5">

                                            <span className="font-outfit text-sm text-charcoal">
                                                {order.id}
                                            </span>

                                        </td>

                                        {/* Order Type */}

                                        <td className="px-4 py-5">

                                            <div className="flex items-center gap-2">

                                                <Icon
                                                    size={17}
                                                    className="text-muted"
                                                />

                                                <span className="whitespace-nowrap text-sm font-semibold text-charcoal">
                                                    {order.type}
                                                </span>

                                            </div>

                                        </td>

                                        {/* Order Amount */}

                                        <td className="px-4 py-5">

                                            <span className="font-outfit text-sm text-charcoal tabular-nums">
                                                ₹{order.amount.toLocaleString("en-IN")}
                                            </span>

                                        </td>

                                        {/* Order Status */}

                                        <td className="px-4 py-5">

                                            <span
                                                className={cn(
                                                    "inline-flex items-center gap-2",
                                                    "rounded-full px-3 py-1",
                                                    "whitespace-nowrap",
                                                    "text-xs font-bold",
                                                    statusStyles[order.status]
                                                )}
                                            >

                                                <span className="h-1.5 w-1.5 rounded-full bg-current" />

                                                {order.status}

                                            </span>

                                        </td>

                                        {/* Order Time */}

                                        <td className="whitespace-nowrap px-6 py-5 text-right">

                                            <span className="text-sm font-semibold text-muted">
                                                {order.time}
                                            </span>

                                        </td>

                                    </tr>

                                );
                            })}

                        </tbody>

                    </table>

                </div>

            ) : (

                /* Empty State */

                <div className="flex flex-col items-center justify-center gap-3 px-6 py-16">

                    <ClipboardList
                        size={40}
                        className="text-muted"
                    />

                    <p className="font-bold text-charcoal">
                        No orders yet
                    </p>

                    <p className="text-center text-sm text-muted">
                        New orders will appear here.
                    </p>

                </div>

            )}

        </section>
    );
}