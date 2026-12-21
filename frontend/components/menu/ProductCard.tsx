"use client";

import Image from "next/image";

import { useState, type ReactNode } from "react";

import {
    Clock3,
    Layers3,
    Pencil,
    Power,
    UtensilsCrossed,
} from "lucide-react";

import { cn } from "@/lib/utils";

import {
    formatCurrency,
    formatPriceRange,
} from "@/lib/currency";

import type {
    FoodType,
    Product,
} from "@/types/product";

// Component props

type ProductCardProps = {
    product: Product;
    categoryName: string;
    outletSummary?: ReactNode;
    outletAction?: ReactNode;
    onEdit: (product: Product) => void;
    onToggleStatus: (product: Product) => void;
};

// Food type indicator configuration

const foodTypeConfig: Record<
    FoodType,
    {
        label: string;
        border: string;
        dot: string;
    }
> = {
    VEG: {
        label: "Vegetarian",
        border: "border-green-700",
        dot: "bg-green-700",
    },

    NON_VEG: {
        label: "Non-Vegetarian",
        border: "border-red-700",
        dot: "bg-red-700",
    },

    EGG: {
        label: "Contains Egg",
        border: "border-amber-600",
        dot: "bg-amber-600",
    },
};

export default function ProductCard({
    product,
    categoryName,
    outletSummary,
    outletAction,
    onEdit,
    onToggleStatus,
}: ProductCardProps) {

    // Track failed image URL

    const [failedImage, setFailedImage] =
        useState<string | null>(null);

    // Determine food type information

    const foodType = foodTypeConfig[product.foodType];

    // Get active variants

    const activeVariants = product.variants.filter(
        (variant) => variant.isActive
    );

    // Extract active variant prices

    const prices = activeVariants.map(
        (variant) => variant.pricePaise
    );

    // Generate formatted price range

    const priceRange = formatPriceRange(prices);

    // Check image availability

    const imageUrl = product.imageUrl?.trim();

    const hasImage =
        Boolean(imageUrl) &&
        failedImage !== imageUrl &&
        (
            /^\/(?!\/)/.test(imageUrl) ||
            /^https:\/\//i.test(imageUrl)
        );

    return (
        <article
            className={cn(
                "group flex h-full min-w-0 flex-col",
                "overflow-hidden rounded-card",
                "border border-border bg-white",
                "shadow-card",
                "transition-all duration-300",
                "motion-reduce:transition-none",
                "hover:-translate-y-1",
                "hover:shadow-lg",

                !product.isActive &&
                "border-stone-200"
            )}
        >

            {/* Product Image Section */}

            <div
                className="
                    relative shrink-0 aspect-[16/10]
                    w-full overflow-hidden
                    bg-cream
                "
            >

                {/* Product Photography */}

                {hasImage && imageUrl ? (

                    <Image
                        src={imageUrl}
                        alt={product.name}
                        fill
                        unoptimized
                        sizes="
                            (max-width: 640px) 100vw,
                            (max-width: 1024px) 50vw,
                            (max-width: 1536px) 33vw,
                            25vw
                        "
                        onError={() =>
                            setFailedImage(imageUrl)
                        }
                        className={cn(
                            "object-cover",
                            "transition-transform duration-500",
                            "motion-reduce:transition-none",
                            "group-hover:scale-105",

                            !product.isActive &&
                            "grayscale opacity-70"
                        )}
                    />

                ) : (

                    // Image fallback

                    <div
                        className="
                            flex h-full w-full
                            flex-col items-center
                            justify-center gap-3
                            bg-cream
                        "
                    >

                        <div
                            className="
                                flex h-16 w-16
                                items-center justify-center
                                rounded-2xl
                                bg-tomato-light
                                text-tomato
                                transition-transform duration-300
                                group-hover:scale-110
                            "
                        >

                            <UtensilsCrossed
                                size={30}
                                strokeWidth={1.8}
                            />

                        </div>

                        <span
                            className="
                                font-nunito
                                text-xs font-bold
                                text-muted
                            "
                        >
                            No image available
                        </span>

                    </div>

                )}

                {/* Food Type Indicator */}

                <div
                    title={foodType.label}
                    role="img"
                    aria-label={foodType.label}
                    className="
                        absolute left-4 top-4
                        flex h-8 w-8
                        items-center justify-center
                        rounded-lg
                        bg-white
                        shadow-md
                    "
                >

                    <div
                        className={cn(
                            "flex h-[18px] w-[18px]",
                            "items-center justify-center",
                            "rounded-[3px] border-2",

                            foodType.border
                        )}
                    >

                        <span
                            className={cn(
                                "h-2 w-2 rounded-full",
                                foodType.dot
                            )}
                        />

                    </div>

                </div>

                {/* Product Status Badge */}

                <div
                    className={cn(
                        "absolute right-4 top-4",
                        "inline-flex items-center gap-1.5",
                        "rounded-full px-3 py-1.5",
                        "font-nunito text-xs font-bold",
                        "shadow-sm",

                        product.isActive
                            ? "bg-green-50 text-basil"
                            : "bg-red-50 text-tomato"
                    )}
                >

                    <span
                        className="
                            h-1.5 w-1.5
                            rounded-full
                            bg-current
                        "
                    />

                    {product.isActive
                        ? "Product active"
                        : "Product inactive"}

                </div>

                {/* Preparation Time */}

                {product.preparationTime > 0 && (

                    <div
                        className="
                            absolute bottom-4 left-4
                            inline-flex items-center gap-1.5
                            rounded-lg
                            bg-charcoal/85
                            px-3 py-1.5
                            font-outfit
                            text-xs font-semibold
                            text-white
                            backdrop-blur-sm
                        "
                    >

                        <Clock3 size={14} />

                        {product.preparationTime} min

                    </div>

                )}

            </div>

            {/* Product Information */}

            <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">

                {/* Category */}

                <div
                    className="
                        mb-2 flex items-center
                        gap-1.5 text-tomato
                    "
                >

                    <Layers3 size={14} />

                    <span
                        className="
                            truncate
                            font-nunito text-xs
                            font-bold uppercase
                            tracking-wider
                        "
                    >
                        {categoryName}
                    </span>

                </div>

                {/* Product Name */}

                <h3
                    title={product.name}
                    className="
                        line-clamp-2
                        wrap-break-word
                        font-outfit
                        text-xl font-bold
                        leading-tight
                        text-charcoal
                    "
                >
                    {product.name}
                </h3>

                {/* Product Description */}

                <p
                    className="
                        mt-2 line-clamp-2
                        min-h-10
                        wrap-break-word
                        font-nunito
                        text-sm leading-5
                        text-muted
                    "
                >

                    {product.description ||
                        "No description available."}

                </p>

                {/* Product Variants */}

                <div className="mt-4 flex flex-wrap gap-2">

                    {product.variants.map((variant) => (

                        <span
                            key={variant._id}
                            title={
                                `${variant.name} - Central price ${formatCurrency(
                                    variant.pricePaise
                                )
                                }${variant.isActive
                                    ? ""
                                    : " (Inactive)"
                                }`
                            }
                            className={cn(
                                "rounded-lg",
                                "border px-2.5 py-1",
                                "font-nunito",
                                "text-xs font-bold",
                                "max-w-full wrap-break-word",

                                variant.isActive
                                    ? "border-border bg-cream text-charcoal"
                                    : "border-stone-200 bg-stone-100 text-stone-400 line-through"
                            )}
                        >

                            {variant.name}

                        </span>

                    ))}

                </div>

                {/* Variant Availability Warning */}

                {product.isActive &&
                    activeVariants.length === 0 && (

                        <p
                            className="
                                mt-3 text-xs
                                font-semibold text-tomato
                            "
                        >
                            No active variants available.
                        </p>

                    )}

                {/* Keep both prices and the actions aligned across each row. */}
                <div className="mt-auto pt-5">
                    <div className="border-t border-border pt-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <span className="font-nunito text-sm font-semibold text-muted">
                                Central price
                            </span>
                            <span className="min-w-0 wrap-break-word font-outfit text-sm font-semibold tabular-nums text-charcoal">
                                {activeVariants.length ? priceRange : "—"}
                            </span>
                        </div>
                        {outletSummary}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                        {outletAction}

                        {/* Edit Product */}

                        <button
                            type="button"
                            onClick={() => onEdit(product)}
                            aria-label={`Edit ${product.name} for all outlets`}
                            title="Edit product for all outlets"
                            className="
                                flex h-11 w-11 shrink-0 focus-visible:outline-2 focus-visible:outline-tomato
                                cursor-pointer
                                items-center justify-center
                                rounded-xl
                                border border-border
                                bg-white
                                text-muted
                                transition-all duration-200
                                hover:border-tomato
                                hover:bg-tomato-light
                                hover:text-tomato
                                active:scale-95
                            "
                        >

                            <Pencil
                                size={17}
                                strokeWidth={2}
                            />

                        </button>

                        {/* Activate / Deactivate */}

                        <button
                            type="button"
                            onClick={() =>
                                onToggleStatus(product)
                            }
                            aria-label={
                                product.isActive
                                    ? `Deactivate ${product.name} for all outlets`
                                    : `Activate ${product.name} for all outlets`
                            }
                            title={
                                product.isActive
                                    ? "Deactivate product for all outlets"
                                    : "Activate product for all outlets"
                            }
                            className={cn(
                                "flex h-11 w-11 shrink-0 focus-visible:outline-2 focus-visible:outline-tomato",
                                "cursor-pointer",
                                "items-center justify-center",
                                "rounded-xl border",
                                "transition-all duration-200",
                                "active:scale-95",

                                product.isActive
                                    ? "border-red-100 bg-red-50 text-tomato hover:border-tomato hover:bg-tomato hover:text-white"
                                    : "border-green-100 bg-green-50 text-basil hover:border-basil hover:bg-basil hover:text-white"
                            )}
                        >

                            <Power
                                size={17}
                                strokeWidth={2}
                            />

                        </button>

                    </div>

                </div>

            </div>

        </article>
    );
}
