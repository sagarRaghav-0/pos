"use client";

import Image from "next/image";
import { useState } from "react";

import {
    PackageOpen,
    Pizza,
    Trophy,
} from "lucide-react";

type Product = {
    id: number;
    name: string;
    image: string;
    quantity: number;
    revenue: number;
};

// Temporary sample data

const products: Product[] = [
    {
        id: 1,
        name: "Margherita Pizza",
        image: "/images/menu/margherita.webp",
        quantity: 24,
        revenue: 4776,
    },
    {
        id: 2,
        name: "Farmhouse Pizza",
        image: "/images/menu/farmhouse.webp",
        quantity: 18,
        revenue: 5382,
    },
    {
        id: 3,
        name: "Paneer Tikka Pizza",
        image: "/images/menu/paneer-tikka.webp",
        quantity: 15,
        revenue: 4485,
    },
    {
        id: 4,
        name: "Garlic Bread",
        image: "/images/menu/garlic-bread.webp",
        quantity: 12,
        revenue: 1428,
    },
    {
        id: 5,
        name: "Cold Coffee",
        image: "/images/menu/cold-coffee.webp",
        quantity: 10,
        revenue: 1290,
    },
];

// Product Image Component

function ProductImage({ product }: { product: Product }) {

    const [imageError, setImageError] = useState(false);

    return (
        <div
            className="
                relative
                flex h-14 w-14 shrink-0
                items-center justify-center
                overflow-hidden
                rounded-button
                bg-cream
            "
        >

            {imageError ? (

                <Pizza
                    size={25}
                    className="text-tomato"
                />

            ) : (

                <Image
                    src={product.image}
                    alt={product.name}
                    fill
                    sizes="56px"
                    className="object-cover"
                    onError={() => setImageError(true)}
                />

            )}

        </div>
    );
}

// Main Component

export default function BestSellers() {

    const bestSellers = [...products]
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5);

    const highestQuantity =
        bestSellers[0]?.quantity ?? 0;

    return (
        <section
            className="
                min-w-0
                rounded-card
                border border-border
                bg-white
                p-5
                shadow-card
                sm:p-6
            "
        >

            {/* Section Header */}

            <div className="flex items-center justify-between gap-4">

                <div>

                    <h2 className="font-anton text-2xl text-charcoal">
                        Best Sellers
                    </h2>

                    <p className="mt-1 text-sm font-semibold text-muted">
                        Last 7 days
                    </p>

                </div>

                <div className="rounded-button bg-golden-light p-3">

                    <Trophy
                        size={22}
                        className="text-amber-700"
                    />

                </div>

            </div>

            {/* Product List */}

            {bestSellers.length > 0 ? (

                <div className="mt-7 divide-y divide-border">

                    {bestSellers.map((product, index) => {

                        const percentage =
                            highestQuantity > 0
                                ? (product.quantity / highestQuantity) * 100
                                : 0;

                        return (

                            <div
                                key={product.id}
                                className="
                                    flex items-center gap-3
                                    py-5
                                    first:pt-0
                                    last:pb-0
                                "
                            >

                                {/* Product Image */}

                                <div className="relative shrink-0">

                                    <ProductImage product={product} />

                                    <span
                                        className="
                                            absolute -left-1 -top-1
                                            flex h-5 w-5
                                            items-center justify-center
                                            rounded-full
                                            bg-charcoal
                                            text-[10px] font-bold
                                            text-white
                                        "
                                    >
                                        {index + 1}
                                    </span>

                                </div>

                                {/* Product Details */}

                                <div className="min-w-0 flex-1">

                                    <div className="flex items-center justify-between gap-2">

                                        <p
                                            className="
                                                truncate
                                                text-sm font-bold
                                                text-charcoal
                                            "
                                            title={product.name}
                                        >
                                            {product.name}
                                        </p>

                                        <span
                                            className="
                                                shrink-0
                                                font-outfit
                                                text-sm
                                                text-charcoal
                                                tabular-nums
                                            "
                                        >
                                            ₹{product.revenue.toLocaleString("en-IN")}
                                        </span>

                                    </div>

                                    <p className="mt-1 text-xs font-semibold text-muted">

                                        {product.quantity} sold

                                    </p>

                                    {/* Progress Bar */}

                                    <div
                                        className="
                                            mt-2
                                            h-1.5 w-full
                                            overflow-hidden
                                            rounded-full
                                            bg-cream-dark
                                        "
                                        aria-hidden="true"
                                    >

                                        <div
                                            className="
                                                h-full
                                                rounded-full
                                                bg-tomato
                                                transition-[width]
                                                duration-500
                                            "
                                            style={{
                                                width: `${percentage}%`,
                                            }}
                                        />

                                    </div>

                                </div>

                            </div>

                        );
                    })}

                </div>

            ) : (

                /* Empty State */

                <div className="flex flex-col items-center justify-center gap-3 py-16">

                    <PackageOpen
                        size={40}
                        className="text-muted"
                    />

                    <p className="font-bold text-charcoal">
                        No products sold yet
                    </p>

                    <p className="text-center text-sm text-muted">
                        Your best-selling products will appear here.
                    </p>

                </div>

            )}

        </section>
    );
}