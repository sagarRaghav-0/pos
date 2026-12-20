"use client";

import { useAuth } from "@clerk/nextjs";

import {
    useEffect,
    useState,
} from "react";

import {
    CircleCheck,
    CirclePause,
    FolderOpen,
    Layers3,
    ListFilter,
    LoaderCircle,
    Package,
    Pencil,
    Plus,
    Power,
    RefreshCw,
    Search,
    X,
} from "lucide-react";

import { categoryApi } from "@/lib/categoryApi";

import type {
    Category,
    CategoryFilter,
} from "@/types/category";

import { cn } from "@/lib/utils";

import type { Product } from "@/types/product";
import CategoryForm from "./CategoryForm";
import CategoryStatusDialog from "./CategoryStatusDialog";
import ProductForm from "./ProductForm";
import ProductList from "./ProductList";
import ProductStatusDialog from "./ProductStatusDialog";

type ProductAction =
    | { kind: "create" }
    | { kind: "edit"; product: Product }
    | { kind: "status"; product: Product };

// Component props

type MenuContentProps = {
    outletId: string;
    outletName: string;
};

// Available menu tabs

type MenuTab = "categories" | "products";

// Available category filters

const filters: {
    label: string;
    value: CategoryFilter;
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

export default function MenuContent({
    outletId,
    outletName,
}: MenuContentProps) {
    const { getToken } = useAuth();

    // UI states

    const [activeTab, setActiveTab] =
        useState<MenuTab>("categories");

    const [search, setSearch] = useState("");

    const [filter, setFilter] =
        useState<CategoryFilter>("all");

    // Category data

    const [categories, setCategories] =
        useState<Category[]>([]);

    // Request states

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [refreshKey, setRefreshKey] = useState(0);

    // Category form states

    const [isFormOpen, setIsFormOpen] =
        useState(false);

    const [selectedCategory, setSelectedCategory] =
        useState<Category | undefined>(undefined);

    // Success notification

    const [successMessage, setSuccessMessage] =
        useState("");

    // Category status confirmation state

    const [statusCategory, setStatusCategory] =
        useState<Category | null>(null);

    // Only one product dialog can be open at a time.
    const [productAction, setProductAction] =
        useState<ProductAction | null>(null);

    const [productRefreshKey, setProductRefreshKey] = useState(0);

    function openProductDialog(action: ProductAction) {
        setSuccessMessage("");
        setProductAction(action);
    }

    function closeProductDialog() {
        setProductAction(null);
    }

    function handleProductSuccess(saved: Product) {
        if (!productAction) return;

        const action = productAction.kind === "status"
            ? (saved.isActive ? "activated" : "deactivated")
            : (productAction.kind === "edit" ? "updated" : "created");

        setSuccessMessage(`${saved.name} ${action} successfully.`);
        closeProductDialog();
        setProductRefreshKey((previous) => previous + 1);
    }

    // Fetch categories from backend

    useEffect(() => {

        const controller = new AbortController();

        const { signal } = controller;

        async function loadCategories() {

            try {

                setLoading(true);

                setError("");

                const api = categoryApi(
                    outletId,
                    getToken
                );

                const response =
                    await api.getCategories(true, signal);

                if (signal.aborted) return;

                setCategories(response.data);

            } catch (error) {

                if (signal.aborted) return;

                setError(
                    error instanceof Error
                        ? error.message
                        : "Unable to load categories."
                );

            } finally {

                if (!signal.aborted) {
                    setLoading(false);
                }

            }
        }

        loadCategories();

        return () => {
            controller.abort();
        };

    }, [outletId, getToken, refreshKey]);

    // Automatically hide success notification

    useEffect(() => {

        if (!successMessage) return;

        const timer = setTimeout(() => {
            setSuccessMessage("");
        }, 3000);

        return () => {
            clearTimeout(timer);
        };

    }, [successMessage]);

    // Calculate category statistics

    const totalCategories = categories.length;

    const activeCategories = categories.filter(
        (category) => category.isActive
    ).length;

    const inactiveCategories =
        totalCategories - activeCategories;

    // Normalize search text

    const searchText = search.trim().toLowerCase();

    // Search and filter categories

    const filteredCategories = categories.filter(
        (category) => {

            const matchesSearch =
                category.name
                    .toLowerCase()
                    .includes(searchText) ||

                (category.description ?? "")
                    .toLowerCase()
                    .includes(searchText);

            const matchesFilter =
                filter === "all" ||

                (filter === "active" &&
                    category.isActive) ||

                (filter === "inactive" &&
                    !category.isActive);

            return matchesSearch && matchesFilter;
        }
    );

    // Refresh category data

    function refreshCategories() {
        setRefreshKey((previous) => previous + 1);
    }

    // Reset search and filters

    function clearFilters() {
        setSearch("");
        setFilter("all");
    }

    // Open create category modal

    function openCreateForm() {

        setSuccessMessage("");

        setSelectedCategory(undefined);

        setIsFormOpen(true);
    }

    // Open edit category modal

    function openEditForm(category: Category) {

        setSuccessMessage("");

        setSelectedCategory(category);

        setIsFormOpen(true);
    }

    // Close category modal

    function closeForm() {

        setIsFormOpen(false);

        setSelectedCategory(undefined);
    }

    // Handle successful category submission

    function handleFormSuccess() {

        const message = selectedCategory
            ? "Category updated successfully."
            : "Category created successfully.";

        setSuccessMessage(message);

        closeForm();

        clearFilters();

        refreshCategories();
    }

    // Open category status confirmation dialog

    function openStatusDialog(category: Category) {

        setSuccessMessage("");

        setStatusCategory(category);
    }

    // Close category status confirmation dialog

    function closeStatusDialog() {

        setStatusCategory(null);
    }

    // Handle successful category status update

    function handleStatusSuccess() {

        if (!statusCategory) return;

        const message = statusCategory.isActive
            ? `${statusCategory.name} deactivated successfully.`
            : `${statusCategory.name} activated successfully.`;

        setSuccessMessage(message);

        closeStatusDialog();

        refreshCategories();
    }


    // Statistics card configuration

    const statistics = [
        {
            title: "Total Categories",
            value: totalCategories,
            icon: Layers3,
            color: "text-tomato",
            background: "bg-tomato-light",
        },
        {
            title: "Active Categories",
            value: activeCategories,
            icon: CircleCheck,
            color: "text-basil",
            background: "bg-green-50",
        },
        {
            title: "Inactive Categories",
            value: inactiveCategories,
            icon: CirclePause,
            color: "text-amber-700",
            background: "bg-amber-50",
        },
    ];

    return (
        <div className="space-y-6">

            {/* Success Notification */}

            {successMessage && (

                <div
                    role="status"
                    className="
                        fixed right-4 top-5 z-[60]
                        flex items-center gap-3
                        rounded-2xl
                        border border-green-200
                        bg-white
                        px-5 py-4
                        shadow-xl
                        sm:right-8
                    "
                >

                    <div
                        className="
                            flex h-9 w-9
                            shrink-0 items-center
                            justify-center rounded-full
                            bg-green-50 text-basil
                        "
                    >

                        <CircleCheck size={21} />

                    </div>

                    <p className="font-nunito text-sm font-bold text-charcoal">
                        {successMessage}
                    </p>

                    <button
                        type="button"
                        aria-label="Dismiss notification"
                        onClick={() => setSuccessMessage("")}
                        className="
                            cursor-pointer p-1
                            text-muted
                            transition-colors
                            hover:text-charcoal
                        "
                    >
                        <X size={18} />
                    </button>

                </div>

            )}

            {/* Menu Navigation */}

            <section
                className="
                    flex flex-wrap items-center
                    justify-between gap-4
                "
            >

                <div
                    className="
                        inline-flex items-center gap-1
                        rounded-button
                        border border-border
                        bg-white p-1.5
                        shadow-card
                    "
                >

                    {/* Categories Tab */}

                    <button
                        type="button"
                        aria-pressed={activeTab === "categories"}
                        onClick={() => setActiveTab("categories")}
                        className={cn(
                            "flex cursor-pointer items-center gap-2",
                            "rounded-lg px-4 py-2.5",
                            "font-outfit text-sm font-bold",
                            "transition-all duration-200",

                            activeTab === "categories"
                                ? "bg-tomato text-white shadow-button"
                                : "text-muted hover:bg-cream hover:text-charcoal"
                        )}
                    >

                        <Layers3 size={18} />

                        Categories

                    </button>

                    {/* Products Tab */}

                    <button
                        type="button"
                        aria-pressed={activeTab === "products"}
                        onClick={() => setActiveTab("products")}
                        className={cn(
                            "flex cursor-pointer items-center gap-2",
                            "rounded-lg px-4 py-2.5",
                            "font-outfit text-sm font-bold",
                            "transition-all duration-200",

                            activeTab === "products"
                                ? "bg-tomato text-white shadow-button"
                                : "text-muted hover:bg-cream hover:text-charcoal"
                        )}
                    >

                        <Package size={18} />

                        Products

                    </button>

                </div>

                {/* Category Action Buttons */}

                {activeTab === "categories" && (

                    <div className="flex flex-wrap items-center gap-3">

                        {/* Refresh Button */}

                        <button
                            type="button"
                            onClick={refreshCategories}
                            disabled={loading}
                            className="
                                flex cursor-pointer items-center gap-2
                                rounded-button
                                border border-border
                                bg-white px-4 py-3
                                font-outfit text-sm font-bold
                                text-charcoal
                                shadow-card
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

                        {/* Add Category Button */}

                        <button
                            type="button"
                            onClick={openCreateForm}
                            disabled={loading}
                            className="
                                flex cursor-pointer
                                items-center justify-center
                                gap-2
                                rounded-button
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

                            Add Category

                        </button>

                    </div>

                )}

            </section>

            {/* Categories Workspace */}

            {activeTab === "categories" && (

                <>

                    {/* Statistics Cards */}

                    <section className="grid grid-cols-1 gap-5 sm:grid-cols-3">

                        {statistics.map((stat) => {

                            const Icon = stat.icon;

                            return (

                                <article
                                    key={stat.title}
                                    className="
                                        flex items-center justify-between
                                        rounded-card
                                        border border-border
                                        bg-white p-5
                                        shadow-card
                                        lg:p-6
                                    "
                                >

                                    <div>

                                        <p className="font-nunito text-sm font-bold text-muted">
                                            {stat.title}
                                        </p>

                                        <h2 className="mt-2 font-outfit text-3xl font-bold text-charcoal">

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

                    {/* Categories Section */}

                    <section
                        className="
                            overflow-hidden
                            rounded-card
                            border border-border
                            bg-white
                            shadow-card
                        "
                    >

                        {/* Section Header */}

                        <div className="border-b border-border p-5 lg:p-6">

                            <h2 className="font-anton text-2xl text-charcoal">
                                Menu Categories
                            </h2>

                            <p className="mt-1 font-nunito text-sm font-semibold text-muted">
                                Organize your menu into categories.
                            </p>

                            {/* Search and Filter Section */}

                            <div
                                className="
                                    mt-6 flex flex-col gap-4
                                    lg:flex-row
                                    lg:items-center
                                    lg:justify-between
                                "
                            >

                                {/* Search Input */}

                                <div className="relative w-full lg:max-w-md">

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
                                        value={search}
                                        onChange={(event) =>
                                            setSearch(event.target.value)
                                        }
                                        placeholder="Search categories..."
                                        aria-label="Search categories"
                                        className="
                                            w-full rounded-button
                                            border border-border
                                            bg-cream
                                            py-3 pl-11 pr-4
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

                                {/* Filter Buttons */}

                                <div className="flex flex-wrap items-center gap-2">

                                    <ListFilter
                                        size={18}
                                        className="mr-1 text-muted"
                                    />

                                    {filters.map((item) => (

                                        <button
                                            key={item.value}
                                            type="button"
                                            aria-pressed={
                                                filter === item.value
                                            }
                                            onClick={() =>
                                                setFilter(item.value)
                                            }
                                            className={cn(
                                                "cursor-pointer",
                                                "rounded-button",
                                                "px-4 py-2.5",
                                                "font-outfit",
                                                "text-sm font-bold",
                                                "transition-colors duration-200",

                                                filter === item.value
                                                    ? "bg-charcoal text-white"
                                                    : "bg-cream text-muted hover:text-charcoal"
                                            )}
                                        >

                                            {item.label}

                                        </button>

                                    ))}

                                </div>

                            </div>

                        </div>

                        {/* Loading State */}

                        {loading && (

                            <div
                                role="status"
                                className="
                                    flex flex-col
                                    items-center justify-center
                                    gap-4 py-20
                                "
                            >

                                <LoaderCircle
                                    size={34}
                                    className="animate-spin text-tomato"
                                />

                                <p className="font-nunito font-semibold text-muted">
                                    Loading categories...
                                </p>

                            </div>

                        )}

                        {/* Error State */}

                        {!loading && error && (

                            <div
                                role="alert"
                                className="
                                    flex flex-col
                                    items-center justify-center
                                    gap-4 px-5 py-16
                                    text-center
                                "
                            >

                                <p className="font-nunito font-bold text-tomato">
                                    {error}
                                </p>

                                <button
                                    type="button"
                                    onClick={refreshCategories}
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

                            </div>

                        )}

                        {/* Empty State */}

                        {!loading &&
                            !error &&
                            filteredCategories.length === 0 && (

                                <div
                                    className="
                                        flex flex-col items-center
                                        justify-center
                                        px-5 py-16
                                        text-center
                                    "
                                >

                                    <div
                                        className="
                                            mb-5 flex h-16 w-16
                                            items-center justify-center
                                            rounded-2xl bg-tomato-light
                                        "
                                    >

                                        <FolderOpen
                                            size={30}
                                            className="text-tomato"
                                        />

                                    </div>

                                    <h3 className="font-anton text-xl text-charcoal">

                                        {categories.length === 0
                                            ? "No categories yet"
                                            : "No matching categories"}

                                    </h3>

                                    <p className="mt-2 text-sm text-muted">

                                        {categories.length === 0
                                            ? "Create your first menu category."
                                            : "Try another search or change the filter."}

                                    </p>

                                    {categories.length > 0 ? (

                                        <button
                                            type="button"
                                            onClick={clearFilters}
                                            className="
                                                mt-4 cursor-pointer
                                                font-outfit text-sm
                                                font-bold text-tomato
                                                hover:underline
                                            "
                                        >
                                            Clear Filters
                                        </button>

                                    ) : (

                                        <button
                                            type="button"
                                            onClick={openCreateForm}
                                            className="
                                                mt-5 flex cursor-pointer
                                                items-center gap-2
                                                rounded-button bg-tomato
                                                px-5 py-3
                                                font-outfit text-sm
                                                font-bold text-white
                                                transition-colors
                                                hover:bg-tomato-dark
                                            "
                                        >
                                            <Plus size={18} />

                                            Create Category

                                        </button>

                                    )}

                                </div>

                            )}

                        {/* Category List */}

                        {!loading &&
                            !error &&
                            filteredCategories.length > 0 && (

                                <div className="divide-y divide-border">

                                    {filteredCategories.map((category) => (

                                        <article
                                            key={category._id}
                                            className="
                                                flex flex-col
                                                justify-between gap-4
                                                p-5 transition-colors
                                                hover:bg-cream/60
                                                sm:flex-row
                                                sm:items-center
                                                lg:p-6
                                            "
                                        >

                                            {/* Category Details */}

                                            <div className="flex min-w-0 items-center gap-4">

                                                <div
                                                    className="
                                                        flex h-12 w-12
                                                        shrink-0 items-center
                                                        justify-center
                                                        rounded-xl
                                                        bg-tomato-light
                                                        text-tomato
                                                    "
                                                >

                                                    <Layers3 size={23} />

                                                </div>

                                                <div className="min-w-0">

                                                    <h3 className="break-words font-outfit text-base font-bold text-charcoal">
                                                        {category.name}
                                                    </h3>

                                                    <p className="mt-1 break-words font-nunito text-sm text-muted">

                                                        {category.description ||
                                                            "No description"}

                                                    </p>

                                                    <p className="mt-2 text-xs font-semibold text-muted">

                                                        Display order:{" "}
                                                        {category.displayOrder}

                                                    </p>

                                                </div>

                                            </div>

                                            {/* Status and Actions */}

                                            <div className="flex shrink-0 items-center justify-between gap-4">

                                                {/* Category Status */}

                                                <span
                                                    className={cn(
                                                        "inline-flex shrink-0",
                                                        "items-center gap-1.5",
                                                        "rounded-full px-3 py-1.5",
                                                        "text-xs font-bold",

                                                        category.isActive
                                                            ? "bg-green-50 text-basil"
                                                            : "bg-red-50 text-tomato"
                                                    )}
                                                >

                                                    <span className="h-1.5 w-1.5 rounded-full bg-current" />

                                                    {category.isActive
                                                        ? "Active"
                                                        : "Inactive"}

                                                </span>

                                                {/* Edit Button */}

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openEditForm(category)
                                                    }
                                                    aria-label={`Edit ${category.name}`}
                                                    title="Edit category"
                                                    className="
                                                        flex h-10 w-10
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

                                                    <Pencil size={17} />

                                                </button>

                                                {/* Activate / Deactivate Button */}

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openStatusDialog(category)
                                                    }
                                                    aria-label={
                                                        category.isActive
                                                            ? `Deactivate ${category.name}`
                                                            : `Activate ${category.name}`
                                                    }
                                                    title={
                                                        category.isActive
                                                            ? "Deactivate category"
                                                            : "Activate category"
                                                    }
                                                    className={cn(
                                                        "flex h-10 w-10",
                                                        "cursor-pointer",
                                                        "items-center justify-center",
                                                        "rounded-xl",
                                                        "border",
                                                        "transition-all duration-200",
                                                        "active:scale-95",

                                                        category.isActive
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

                                        </article>

                                    ))}

                                </div>

                            )}

                        {/* Category Count */}

                        {!loading && !error && (

                            <footer
                                className="
                                    border-t border-border
                                    bg-cream/50
                                    px-6 py-4
                                    text-sm font-semibold
                                    text-muted
                                "
                            >

                                Showing {filteredCategories.length} of{" "}
                                {totalCategories}{" "}
                                {totalCategories === 1
                                    ? "category"
                                    : "categories"}

                            </footer>

                        )}

                    </section>

                </>

            )}

            {/* Wait for categories so product names and forms have the right options. */}
            {activeTab === "products" && (
                loading ? (
                    <div role="status" className="flex items-center justify-center gap-3 rounded-card bg-white py-16 text-muted shadow-card">
                        <LoaderCircle size={24} className="animate-spin text-tomato" />
                        Loading menu categories…
                    </div>
                ) : error ? (
                    <div role="alert" className="rounded-card bg-white p-6 text-center shadow-card">
                        <p className="font-semibold text-tomato">{error}</p>
                        <button
                            type="button"
                            onClick={refreshCategories}
                            className="mt-4 cursor-pointer rounded-button bg-tomato px-5 py-3 font-outfit font-bold text-white hover:bg-tomato-dark"
                        >
                            Retry loading categories
                        </button>
                    </div>
                ) : (
                    <ProductList
                        key={outletId}
                        outletId={outletId}
                        outletName={outletName}
                        categories={categories}
                        refreshKey={productRefreshKey}
                        onCreate={() => openProductDialog({ kind: "create" })}
                        onEdit={(product) => openProductDialog({ kind: "edit", product })}
                        onToggleStatus={(product) => openProductDialog({ kind: "status", product })}
                    />
                )
            )}

            {productAction && productAction.kind !== "status" && (
                <ProductForm
                    key={productAction.kind === "edit" ? productAction.product._id : "create"}
                    outletId={outletId}
                    categories={categories}
                    product={productAction.kind === "edit" ? productAction.product : null}
                    onClose={closeProductDialog}
                    onSuccess={handleProductSuccess}
                />
            )}

            {productAction?.kind === "status" && (
                <ProductStatusDialog
                    key={productAction.product._id}
                    outletId={outletId}
                    product={productAction.product}
                    onClose={closeProductDialog}
                    onSuccess={handleProductSuccess}
                />
            )}

            {/* Add and Edit Category Modal */}

            {isFormOpen && (

                <CategoryForm
                    key={selectedCategory?._id ?? "create"}
                    outletId={outletId}
                    category={selectedCategory}
                    onClose={closeForm}
                    onSuccess={handleFormSuccess}
                />

            )}

            {/* Activate and Deactivate Confirmation Dialog */}

            {statusCategory && (

                <CategoryStatusDialog
                    key={statusCategory._id}
                    outletId={outletId}
                    category={statusCategory}
                    onClose={closeStatusDialog}
                    onSuccess={handleStatusSuccess}
                />

            )}

        </div>
    );
}