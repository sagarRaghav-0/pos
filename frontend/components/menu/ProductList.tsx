"use client";

import { useAuth } from "@clerk/nextjs";

import {
    useEffect,
    useState,
} from "react";

import {
    CircleCheck,
    CirclePause,
    LoaderCircle,
    Package,
    Plus,
    RefreshCw,
    Search,
    SearchX,
    Settings,
    SlidersHorizontal,
    X,
} from "lucide-react";

import { getOutletPrices, summarize, type PriceSummary } from "@/lib/outletPrices";
import OutletSettingsModal from "./OutletSettingsModal";
import ProductCard from "./ProductCard";

import { productApi } from "@/lib/productApi";

import { cn } from "@/lib/utils";

import type { Category } from "@/types/category";

import type {
    Product,
    ProductFoodFilter,
    ProductStatusFilter,
} from "@/types/product";

// Component props

type ProductListProps = {
    outletId: string;
    outletName?: string;
    categories: Category[];
    refreshKey: number;
    onCreate: () => void;
    onEdit: (product: Product) => void;
    onToggleStatus: (product: Product) => void;
};

// Product status filters

const statusFilters: {
    label: string;
    value: ProductStatusFilter;
}[] = [
        {
            label: "All",
            value: "all",
        },
        {
            label: "Active",
            value: "active",
        },
        {
            label: "Inactive",
            value: "inactive",
        },
    ];

// Food type filters

const foodFilters: {
    label: string;
    value: ProductFoodFilter;
}[] = [
        {
            label: "All Food Types",
            value: "all",
        },
        {
            label: "Vegetarian",
            value: "VEG",
        },
        {
            label: "Non-Vegetarian",
            value: "NON_VEG",
        },
        {
            label: "Contains Egg",
            value: "EGG",
        },
    ];

const inr = new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function outletPrice(effective: PriceSummary) {
    const { minPricePaise: low, maxPricePaise: high, canSell } = effective;
    if (!canSell || low == null || high == null) return "Unavailable";
    const first = inr.format(low / 100);
    return low === high ? first : first + " – " + inr.format(high / 100);
}

function outletLabel(effective: PriceSummary) {
    if (effective.canSell) {
        return effective.custom
            ? "Custom pricing" : "Central pricing";
    }
    switch (effective.reason) {
        case "CATEGORY_INACTIVE": return "Category inactive";
        case "PRODUCT_INACTIVE": return "Product inactive";
        case "PRODUCT_OUT_OF_STOCK": return "Out of stock";
        case "PRODUCT_UNAVAILABLE": return "Disabled here";
        default: return "No sizes available";
    }
}

function OutletSummary({ data, loading, retry }: {
    data: PriceSummary | undefined;
    loading: boolean;
    retry: () => void;
}) {
    const failed = !data && !loading;
    return (
        <div className="mt-2 flex min-h-16 flex-wrap items-center justify-between gap-2 rounded-xl bg-cream px-3 py-2">
            <div className="min-w-0">
                <p className="font-nunito text-xs font-bold text-muted">Outlet price</p>
                <p className="font-outfit text-lg font-bold text-tomato tabular-nums wrap-break-word">
                    {data ? outletPrice(data) : failed ? "Couldn’t load price" : "Loading…"}
                </p>
            </div>
            {data ? (
                <span className={cn("rounded-full px-2 py-1 text-xs font-bold",
                    data.canSell ? "bg-green-50 text-basil" : "bg-tomato-light text-tomato")}>
                    {outletLabel(data)}
                </span>
            ) : failed && (
                <button type="button" className="p-2 text-sm font-bold text-tomato"
                    onClick={retry}>
                    Retry
                </button>
            )}
        </div>
    );
}

export default function ProductList({
    outletId,
    outletName,
    categories,
    refreshKey,
    onCreate,
    onEdit,
    onToggleStatus,
}: ProductListProps) {

    const { getToken } = useAuth();

    // Match results to the current request instead of resetting state in effects.
    const [reload, setReload] = useState(0);
    const productKey = JSON.stringify([outletId, refreshKey, reload]);
    const priceKey = JSON.stringify([
        productKey,
        categories.map(c => c._id + ":" + c.isActive).sort(),
    ]);

    const [catalog, setCatalog] = useState<{
        key: string;
        items: Product[];
        error: string;
    } | null>(null);
    const loading = catalog?.key !== productKey;
    const products = catalog?.key === productKey ? catalog.items : [];
    const error = catalog?.key === productKey ? catalog.error : "";

    type PriceSnapshot = { key: string; rows: Record<string, PriceSummary> };
    const [batch, setBatch] = useState<PriceSnapshot | null>(null);
    const [edits, setEdits] = useState<PriceSnapshot | null>(null);
    const pricesLoading = batch?.key !== priceKey;
    const prices: Record<string, PriceSummary> = batch?.key === priceKey ? batch.rows : {};
    const savedPrices: Record<string, PriceSummary> = edits?.key === priceKey ? edits.rows : {};

    // Keep the selected product tied to the outlet where it was opened.
    const [selection, setSelection] = useState<{
        outletId: string;
        productId: string;
    } | null>(null);

    const [saved, setSaved] = useState<{
        outletId: string;
        productId: string;
    } | null>(null);

    useEffect(() => {
        if (!saved) return;
        const timer = window.setTimeout(() => setSaved(null), 4000);
        return () => window.clearTimeout(timer);
    }, [saved]);

    // Search and filter states

    const [search, setSearch] = useState("");

    const [selectedCategory, setSelectedCategory] =
        useState("all");

    const [statusFilter, setStatusFilter] =
        useState<ProductStatusFilter>("all");

    const [foodFilter, setFoodFilter] =
        useState<ProductFoodFilter>("all");

    // One summary request per list load. Modal saves override a late list response.
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        getOutletPrices(outletId, getToken, signal)
            .then(rows => {
                if (!signal.aborted) setBatch({ key: priceKey, rows });
            })
            .catch(() => {
                // An empty completed batch enables the retry control.
                if (!signal.aborted) setBatch({ key: priceKey, rows: {} });
            });

        return () => controller.abort();
    }, [outletId, getToken, priceKey]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        productApi(outletId, getToken)
            .getProducts({ includeInactive: true, signal })
            .then(response => {
                if (!signal.aborted) {
                    setCatalog({ key: productKey, items: response.data, error: "" });
                }
            })
            .catch((reason: unknown) => {
                if (!signal.aborted) {
                    setCatalog({
                        key: productKey,
                        items: [],
                        error: reason instanceof Error ? reason.message : "Unable to load products.",
                    });
                }
            });

        return () => controller.abort();
    }, [outletId, getToken, productKey]);

    // Create category lookup map

    const categoryMap = new Map(
        categories.map((category) => [
            category._id,
            category,
        ])
    );

    // Product statistics

    const totalProducts = products.length;

    const activeProducts = products.filter(
        (product) => product.isActive
    ).length;

    const inactiveProducts =
        totalProducts - activeProducts;

    // Normalize search text

    const searchText = search.trim().toLowerCase();

    // Apply all filters

    const filteredProducts = products.filter(
        (product) => {

            // Search by product name or description

            const matchesSearch =
                product.name
                    .toLowerCase()
                    .includes(searchText) ||

                (product.description ?? "")
                    .toLowerCase()
                    .includes(searchText);

            // Filter by category

            const matchesCategory =
                selectedCategory === "all" ||
                product.categoryId === selectedCategory;

            // Filter by food type

            const matchesFood =
                foodFilter === "all" ||
                product.foodType === foodFilter;

            // Filter by product status

            const matchesStatus =
                statusFilter === "all" ||

                (
                    statusFilter === "active" &&
                    product.isActive
                ) ||

                (
                    statusFilter === "inactive" &&
                    !product.isActive
                );

            return (
                matchesSearch &&
                matchesCategory &&
                matchesFood &&
                matchesStatus
            );
        }
    );

    // Check whether filters are applied

    const hasFilters =
        searchText !== "" ||
        selectedCategory !== "all" ||
        foodFilter !== "all" ||
        statusFilter !== "all";

    // Reset filters

    function clearFilters() {

        setSearch("");

        setSelectedCategory("all");

        setFoodFilter("all");

        setStatusFilter("all");
    }

    // Refresh products

    function refreshProducts() {

        setReload((previous) => previous + 1);
    }

    // Statistics configuration

    const statistics = [
        {
            title: "Total Products",
            value: totalProducts,
            icon: Package,
            color: "text-tomato",
            background: "bg-tomato-light",
        },
        {
            title: "Active Products",
            value: activeProducts,
            icon: CircleCheck,
            color: "text-basil",
            background: "bg-green-50",
        },
        {
            title: "Inactive Products",
            value: inactiveProducts,
            icon: CirclePause,
            color: "text-amber-700",
            background: "bg-amber-50",
        },
    ];

    return (

        <div className="space-y-6">

            {/* Product Statistics */}

            <section className="grid grid-cols-1 gap-5 sm:grid-cols-3">

                {statistics.map((stat) => {

                    const Icon = stat.icon;

                    return (

                        <article
                            key={stat.title}
                            className="
                                flex items-center
                                justify-between
                                rounded-card
                                border border-border
                                bg-white p-5
                                shadow-card
                                lg:p-6
                            "
                        >

                            <div>

                                <p
                                    className="
                                        font-nunito
                                        text-sm font-bold
                                        text-muted
                                    "
                                >
                                    {stat.title}
                                </p>

                                <h2
                                    className="
                                        mt-2 font-outfit
                                        text-3xl font-bold
                                        text-charcoal
                                    "
                                >

                                    {loading || error
                                        ? "—"
                                        : stat.value}

                                </h2>

                            </div>

                            <div
                                className={cn(
                                    "flex h-12 w-12 shrink-0",
                                    "items-center justify-center",
                                    "rounded-xl",
                                    stat.background,
                                    stat.color
                                )}
                            >

                                <Icon size={24} />

                            </div>

                        </article>

                    );
                })}

            </section>

            {/* Product Toolbar */}

            <section
                className="
                    rounded-card
                    border border-border
                    bg-white p-5
                    shadow-card
                    lg:p-6
                "
            >

                {/* Heading and Actions */}

                <div
                    className="
                        flex flex-col gap-4
                        sm:flex-row
                        sm:items-center
                        sm:justify-between
                    "
                >

                    <div>

                        <h2 className="font-anton text-2xl text-charcoal">
                            Menu Products
                        </h2>

                        <p
                            className="
                                mt-1 font-nunito
                                text-sm font-semibold
                                text-muted
                            "
                        >
                            Central prices apply across branches. Outlet prices include only sizes you can sell here.
                        </p>

                    </div>

                    {/* Action Buttons */}

                    <div className="flex flex-wrap items-center gap-3">

                        {/* Refresh Button */}

                        <button
                            type="button"
                            onClick={refreshProducts}
                            disabled={loading}
                            className="
                                flex cursor-pointer
                                items-center gap-2
                                rounded-button
                                border border-border
                                bg-white px-4 py-3
                                font-outfit
                                text-sm font-bold
                                text-charcoal
                                transition-colors
                                hover:border-tomato
                                hover:text-tomato
                                disabled:cursor-not-allowed
                                disabled:opacity-60
                            "
                        >

                            <RefreshCw
                                size={17}
                                className={cn(
                                    loading && "animate-spin"
                                )}
                            />

                            Refresh

                        </button>

                        {/* Add Product Button */}

                        <button
                            type="button"
                            onClick={onCreate}
                            disabled={loading}
                            className="
                                flex cursor-pointer
                                items-center justify-center
                                gap-2 rounded-button
                                bg-tomato
                                px-5 py-3
                                font-outfit
                                text-sm font-bold
                                text-white
                                shadow-button
                                transition-all duration-200
                                hover:bg-tomato-dark
                                active:scale-95
                                disabled:cursor-not-allowed
                                disabled:opacity-60
                            "
                        >

                            <Plus
                                size={19}
                                strokeWidth={2.5}
                            />

                            Add Product

                        </button>

                    </div>

                </div>

                {/* Search and Dropdown Filters */}

                <div
                    className="
                        mt-6 grid grid-cols-1
                        gap-4
                        md:grid-cols-2
                        xl:grid-cols-4
                    "
                >

                    {/* Search Products */}

                    <div className="relative md:col-span-2">

                        <Search
                            size={19}
                            className="
                                pointer-events-none
                                absolute left-4 top-1/2
                                -translate-y-1/2
                                text-muted
                            "
                        />

                        <input
                            type="search"
                            placeholder="Search products..."
                            aria-label="Search products"
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                            className="
                                w-full rounded-button
                                border border-border
                                bg-cream py-3
                                pl-11 pr-4
                                font-nunito
                                text-sm font-semibold
                                text-charcoal
                                outline-none
                                transition-all
                                placeholder:text-muted
                                focus:border-tomato
                                focus:ring-2
                                focus:ring-tomato/10
                            "
                        />

                    </div>

                    {/* Category Dropdown */}

                    <select
                        aria-label="Filter by category"
                        value={selectedCategory}
                        onChange={(event) =>
                            setSelectedCategory(
                                event.target.value
                            )
                        }
                        className="
                            w-full min-w-0
                            cursor-pointer
                            rounded-button
                            border border-border
                            bg-cream px-4 py-3
                            font-nunito
                            text-sm font-bold
                            text-charcoal
                            outline-none
                            transition-all
                            focus:border-tomato
                            focus:ring-2
                            focus:ring-tomato/10
                        "
                    >

                        <option value="all">
                            All Categories
                        </option>

                        {categories.map((category) => (

                            <option
                                key={category._id}
                                value={category._id}
                            >

                                {category.name}

                                {!category.isActive
                                    ? " (Inactive)"
                                    : ""}

                            </option>

                        ))}

                    </select>

                    {/* Food Type Dropdown */}

                    <select
                        aria-label="Filter by food type"
                        value={foodFilter}
                        onChange={(event) => {

                            const selected = foodFilters.find(
                                (item) =>
                                    item.value === event.target.value
                            );

                            if (selected) {
                                setFoodFilter(selected.value);
                            }

                        }}
                        className="
                            w-full min-w-0
                            cursor-pointer
                            rounded-button
                            border border-border
                            bg-cream px-4 py-3
                            font-nunito
                            text-sm font-bold
                            text-charcoal
                            outline-none
                            transition-all
                            focus:border-tomato
                            focus:ring-2
                            focus:ring-tomato/10
                        "
                    >

                        {foodFilters.map((item) => (

                            <option
                                key={item.value}
                                value={item.value}
                            >
                                {item.label}
                            </option>

                        ))}

                    </select>

                </div>

                {/* Status Filters */}

                <div
                    className="
                        mt-5 flex flex-wrap
                        items-center justify-between
                        gap-4
                    "
                >

                    <div className="flex flex-wrap items-center gap-2">

                        <SlidersHorizontal
                            size={18}
                            className="mr-1 text-muted"
                        />

                        {statusFilters.map((item) => (

                            <button
                                key={item.value}
                                type="button"
                                aria-pressed={
                                    statusFilter === item.value
                                }
                                onClick={() =>
                                    setStatusFilter(item.value)
                                }
                                className={cn(
                                    "cursor-pointer",
                                    "rounded-button",
                                    "px-4 py-2.5",
                                    "font-outfit",
                                    "text-sm font-bold",
                                    "transition-colors duration-200",

                                    statusFilter === item.value
                                        ? "bg-charcoal text-white"
                                        : "bg-cream text-muted hover:text-charcoal"
                                )}
                            >

                                {item.label}

                            </button>

                        ))}

                    </div>

                    {/* Clear Filters */}

                    {hasFilters && (

                        <button
                            type="button"
                            onClick={clearFilters}
                            className="
                                flex cursor-pointer
                                items-center gap-1.5
                                font-outfit
                                text-sm font-bold
                                text-tomato
                                hover:underline
                            "
                        >

                            <X size={16} />

                            Clear Filters

                        </button>

                    )}

                </div>

            </section>

            {/* Loading State */}

            {loading && (

                <section
                    role="status"
                    className="
                        flex flex-col items-center
                        justify-center gap-4
                        rounded-card
                        border border-border
                        bg-white py-20
                        shadow-card
                    "
                >

                    <LoaderCircle
                        size={36}
                        className="animate-spin text-tomato"
                    />

                    <p className="font-nunito font-semibold text-muted">
                        Loading products...
                    </p>

                </section>

            )}

            {/* Error State */}

            {!loading && error && (

                <section
                    role="alert"
                    className="
                        flex flex-col items-center
                        justify-center gap-4
                        rounded-card
                        border border-border
                        bg-white px-5 py-16
                        text-center shadow-card
                    "
                >

                    <h3 className="font-anton text-2xl text-charcoal">
                        Unable to Load Products
                    </h3>

                    <p className="font-nunito text-sm text-tomato">
                        {error}
                    </p>

                    <button
                        type="button"
                        onClick={refreshProducts}
                        className="
                            cursor-pointer rounded-button
                            bg-tomato px-5 py-3
                            font-outfit text-sm font-bold
                            text-white
                            hover:bg-tomato-dark
                        "
                    >
                        Try Again
                    </button>

                </section>

            )}

            {/* Empty State */}

            {!loading &&
                !error &&
                filteredProducts.length === 0 && (

                    <section
                        className="
                            flex flex-col items-center
                            justify-center
                            rounded-card
                            border border-border
                            bg-white px-6 py-16
                            text-center shadow-card
                        "
                    >

                        <div
                            className="
                                mb-5 flex h-16 w-16
                                items-center justify-center
                                rounded-2xl
                                bg-tomato-light
                                text-tomato
                            "
                        >

                            {products.length === 0
                                ? <Package size={30} />
                                : <SearchX size={30} />}

                        </div>

                        <h3 className="font-anton text-2xl text-charcoal">

                            {products.length === 0
                                ? "No Products Yet"
                                : "No Matching Products"}

                        </h3>

                        <p className="mt-2 text-sm text-muted">

                            {products.length === 0
                                ? "Create your first menu product."
                                : "Try changing your search or filters."}

                        </p>

                        <button
                            type="button"
                            onClick={
                                products.length === 0
                                    ? onCreate
                                    : clearFilters
                            }
                            className="
                                mt-5 cursor-pointer
                                rounded-button
                                bg-tomato px-5 py-3
                                font-outfit text-sm
                                font-bold text-white
                                hover:bg-tomato-dark
                            "
                        >

                            {products.length === 0
                                ? "Add Product"
                                : "Clear Filters"}

                        </button>

                    </section>

                )}

            {/* Product Grid */}

            {!loading &&
                !error &&
                filteredProducts.length > 0 && (

                    <>

                        {/* Product Count */}

                        <div className="flex items-center justify-between">

                            <p className="font-nunito text-sm font-semibold text-muted">

                                Showing{" "}

                                <span className="font-bold text-charcoal">
                                    {filteredProducts.length}
                                </span>

                                {" "}of{" "}

                                <span className="font-bold text-charcoal">
                                    {totalProducts}
                                </span>

                                {" "}products

                            </p>

                        </div>

                        {/* Product Cards */}

                        <section
                            className="
                                grid grid-cols-1
                                gap-5
                                sm:grid-cols-2
                                xl:grid-cols-3
                                2xl:grid-cols-4
                            "
                        >

                            {filteredProducts.map((product) => {

                                const category =
                                    categoryMap.get(
                                        product.categoryId
                                    );

                                const categoryName = category
                                    ? `${category.name}${category.isActive
                                        ? ""
                                        : " (Inactive)"
                                    }`
                                    : "Unknown Category";

                                return (

                                    <ProductCard
                                        key={product._id}
                                        product={product}
                                        categoryName={categoryName}
                                        onEdit={onEdit}
                                        onToggleStatus={onToggleStatus}
                                        outletSummary={
                                            <OutletSummary
                                                data={savedPrices[`${outletId}:${product._id}`] ??
                                                    prices[`${outletId}:${product._id}`]}
                                                loading={pricesLoading}
                                                retry={refreshProducts}
                                            />
                                        }
                                        outletAction={
                                            <button
                                                type="button"
                                                aria-haspopup="dialog"
                                                aria-label={`Outlet Settings for ${product.name}`}
                                                onClick={() => {
                                                    setSaved(null);
                                                    setSelection({ outletId, productId: product._id });
                                                }}
                                                className={cn(
                                                    "flex min-h-11 min-w-0 flex-[1_1_8rem] cursor-pointer items-center justify-center gap-1.5",
                                                    "rounded-xl border border-border bg-white px-2 py-2",
                                                    "font-outfit text-sm font-bold text-charcoal",
                                                    "transition-colors hover:border-tomato hover:text-tomato",
                                                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
                                                )}
                                            >
                                                {saved?.outletId === outletId && saved.productId === product._id ? (
                                                    <span role="status" className="flex items-center gap-2 text-basil">
                                                        <CircleCheck size={17} aria-hidden="true" />
                                                        Saved
                                                    </span>
                                                ) : (
                                                    <>
                                                        <Settings className="shrink-0" size={17} aria-hidden="true" />
                                                        Outlet Settings
                                                    </>
                                                )}
                                            </button>
                                        }
                                    />

                                );
                            })}

                        </section>

                    </>

                )}

            {/* Open a fresh editor for the selected product. */}
            {selection && selection.outletId === outletId && (
                <OutletSettingsModal
                    outletId={outletId}
                    {...(outletName ? { outletName } : {})}
                    productId={selection.productId}
                    onClose={() => setSelection(null)}
                    onSuccess={(data) => {
                        setEdits(previous => ({
                            key: priceKey,
                            rows: {
                                ...(previous?.key === priceKey ? previous.rows : {}),
                                [`${selection.outletId}:${selection.productId}`]: summarize(data),
                            },
                        }));
                        setSaved(selection);
                        setSelection(null);
                    }}
                />
            )}

        </div>
    );
}
