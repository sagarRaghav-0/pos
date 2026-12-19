import {
    Clock,
    IndianRupee,
    ReceiptText,
    ShoppingBag,
} from "lucide-react";

import type { ComponentProps } from "react";

import StatsCard from "./StatsCard";

type Statistics = ComponentProps<typeof StatsCard>;

// Temporary sample data

const stats: Statistics[] = [
    {
        title: "Today's Revenue",
        value: "₹12,450",
        icon: IndianRupee,
        color: "green",
        change: 12.5,
        description: "vs yesterday",
    },

    {
        title: "Total Orders",
        value: 48,
        icon: ShoppingBag,
        color: "red",
        change: 8.2,
        description: "vs yesterday",
    },

    {
        title: "Average Bill",
        value: "₹259.38",
        icon: ReceiptText,
        color: "charcoal",
        change: -3.4,
        description: "vs yesterday",
    },

    {
        title: "Active Orders",
        value: 8,
        icon: Clock,
        color: "yellow",
        description: "Currently in progress",
    },
];

export default function DashboardStats() {
    return (
        <section
            aria-label="Dashboard statistics"
            className="
                grid
                grid-cols-1
                gap-5
                sm:grid-cols-2
                xl:grid-cols-4
            "
        >

            {stats.map((item) => (

                <StatsCard
                    key={item.title}
                    {...item}
                />

            ))}

        </section>
    );
}