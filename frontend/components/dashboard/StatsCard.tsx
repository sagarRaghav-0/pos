import {
    Minus,
    TrendingDown,
    TrendingUp,
    type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

type StatsCardProps = {
    title: string;
    value: string | number;
    icon: LucideIcon;
    color: "red" | "green" | "yellow" | "charcoal";
    change?: number;
    description?: string;
};

const colorStyles = {
    red: "bg-tomato-light text-tomato",

    green: "bg-basil-light text-basil",

    yellow: "bg-golden-light text-amber-700",

    charcoal: "bg-stone-100 text-charcoal",
};

export default function StatsCard({
    title,
    value,
    icon: Icon,
    color,
    change,
    description,
}: StatsCardProps) {

    const hasChange = typeof change === "number";

    const isPositive = hasChange && change > 0;

    const isNegative = hasChange && change < 0;

    const TrendIcon = isPositive
        ? TrendingUp
        : isNegative
            ? TrendingDown
            : Minus;

    return (
        <article
            className="
                flex min-w-0 flex-col
                justify-between
                rounded-card
                border border-border
                bg-surface
                p-5
                shadow-card
                transition-shadow duration-200
                hover:shadow-dropdown
                xl:p-6
            "
        >

            {/* Card Header */}

            <div className="flex items-center justify-between gap-3">

                <h3 className="font-nunito text-sm font-bold text-muted">
                    {title}
                </h3>

                <div
                    className={cn(
                        "flex h-11 w-11 shrink-0",
                        "items-center justify-center",
                        "rounded-button",
                        colorStyles[color]
                    )}
                >
                    <Icon
                        size={22}
                        strokeWidth={2}
                    />
                </div>

            </div>

            {/* Statistics Value */}

            <div className="mt-4">

                <p
                    className="
                        wrap-break-word
                        font-outfit
                        text-3xl font-bold
                        tracking-tight
                        text-charcoal
                        tabular-nums
                        xl:text-4xl
                    "
                >
                    {value}
                </p>

            </div>

            {/* Statistics Footer */}

            <div className="mt-4 flex flex-wrap items-center gap-2">

                {hasChange && (

                    <div
                        className={cn(
                            "flex items-center gap-1",
                            "rounded-full px-2 py-1",
                            "text-xs font-bold",

                            isPositive &&
                            "bg-basil-light text-basil",

                            isNegative &&
                            "bg-tomato-light text-tomato",

                            !isPositive &&
                            !isNegative &&
                            "bg-stone-100 text-muted"
                        )}
                    >

                        <TrendIcon size={14} />

                        <span>
                            {change > 0 ? "+" : ""}
                            {change}%
                        </span>

                    </div>

                )}

                {description && (
                    <p className="font-nunito text-xs font-semibold text-muted">
                        {description}
                    </p>
                )}

            </div>

        </article>
    );
}