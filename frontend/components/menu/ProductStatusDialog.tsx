"use client";

import { useAuth } from "@clerk/nextjs";

import {
    useEffect,
    useRef,
    useState,
} from "react";

import {
    AlertCircle,
    AlertTriangle,
    CircleCheck,
    LoaderCircle,
    Package,
    Power,
    X,
} from "lucide-react";

import { productApi } from "@/lib/productApi";

import { formatPriceRange } from "@/lib/currency";

import { cn } from "@/lib/utils";

import type { Product } from "@/types/product";

// Component props

type ProductStatusDialogProps = {
    outletId: string;
    product: Product;
    onClose: () => void;
    onSuccess: (product: Product) => void;
};

export default function ProductStatusDialog({
    outletId,
    product,
    onClose,
    onSuccess,
}: ProductStatusDialogProps) {

    const { getToken } = useAuth();

    const dialogRef =
        useRef<HTMLDialogElement>(null);

    const submittingRef = useRef(false);

    // Request states

    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    // Determine action

    const isDeactivating = product.isActive;

    // Calculate product price range

    const prices = product.variants.map(
        (variant) => variant.pricePaise
    );

    const priceRange = formatPriceRange(prices);

    // Count active variants

    const activeVariants = product.variants.filter(
        (variant) => variant.isActive
    ).length;

    // Prevent activation without active variants

    const cannotActivate =
        !isDeactivating && activeVariants === 0;

    // Dynamic dialog content

    const title = isDeactivating
        ? "Deactivate Product?"
        : "Activate Product?";

    const buttonText = isDeactivating
        ? "Deactivate"
        : "Activate";

    const loadingText = isDeactivating
        ? "Deactivating..."
        : "Activating...";

    // Open modal

    useEffect(() => {

        const dialog = dialogRef.current;

        if (!dialog) return;

        dialog.showModal();

        return () => {
            dialog.close();
        };

    }, []);

    // Close modal safely

    function handleClose() {

        if (submittingRef.current) return;

        onClose();
    }

    // Confirm status change

    async function handleConfirm() {

        if (
            submittingRef.current ||
            cannotActivate
        ) {
            return;
        }

        submittingRef.current = true;

        setSaving(true);

        setError("");

        let updatedProduct: Product | null = null;

        try {

            const api = productApi(
                outletId,
                getToken
            );

            const response = isDeactivating
                ? await api.deactivateProduct(product._id)
                : await api.activateProduct(product._id);

            updatedProduct = response.data;

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : "Unable to update product status."
            );

        } finally {

            submittingRef.current = false;

            setSaving(false);

        }

        if (updatedProduct) {

            onSuccess(updatedProduct);
        }
    }

    return (

        <dialog
            ref={dialogRef}
            aria-labelledby="product-status-title"
            aria-describedby="product-status-description"
            onCancel={(event) => {

                event.preventDefault();

                handleClose();
            }}
            className="
                fixed inset-0
                m-auto
                max-h-[90dvh]
                w-[calc(100%-2rem)]
                max-w-md
                overflow-y-auto
                rounded-3xl
                border border-border
                bg-white
                p-0
                text-charcoal
                shadow-2xl
                backdrop:bg-black/50
                backdrop:backdrop-blur-sm
            "
        >

            {/* Close Button */}

            <div className="flex justify-end px-5 pt-5">

                <button
                    type="button"
                    aria-label="Close confirmation dialog"
                    onClick={handleClose}
                    disabled={saving}
                    className="
                        flex h-9 w-9
                        cursor-pointer
                        items-center justify-center
                        rounded-full
                        bg-cream
                        text-muted
                        transition-colors duration-200
                        hover:bg-tomato-light
                        hover:text-tomato
                        disabled:cursor-not-allowed
                        disabled:opacity-50
                    "
                >

                    <X size={20} />

                </button>

            </div>

            {/* Dialog Content */}

            <div className="px-6 pb-7 text-center">

                {/* Status Icon */}

                <div
                    className={cn(
                        "mx-auto mb-5 flex",
                        "h-20 w-20",
                        "items-center justify-center",
                        "rounded-full",

                        isDeactivating
                            ? "bg-tomato-light text-tomato"
                            : "bg-green-50 text-basil"
                    )}
                >

                    {isDeactivating ? (

                        <AlertTriangle
                            size={36}
                            strokeWidth={2}
                        />

                    ) : (

                        <CircleCheck
                            size={36}
                            strokeWidth={2}
                        />

                    )}

                </div>

                {/* Dialog Title */}

                <h2
                    id="product-status-title"
                    className="
                        font-anton
                        text-3xl
                        text-charcoal
                    "
                >
                    {title}
                </h2>

                {/* Product Information Card */}

                <div
                    className="
                        mt-5 flex items-center
                        gap-4 rounded-2xl
                        border border-border
                        bg-cream
                        p-4 text-left
                    "
                >

                    <div
                        className="
                            flex h-14 w-14
                            shrink-0
                            items-center justify-center
                            rounded-xl
                            bg-white
                            text-tomato
                            shadow-sm
                        "
                    >

                        <Package size={26} />

                    </div>

                    <div className="min-w-0 flex-1">

                        <h3
                            className="
                                wrap-break-word
                                font-outfit
                                text-lg font-bold
                                text-charcoal
                            "
                        >
                            {product.name}
                        </h3>

                        <p
                            className="
                                mt-1 font-outfit
                                text-base font-bold
                                text-tomato
                            "
                        >
                            {priceRange}
                        </p>

                        <p
                            className="
                                mt-1 font-nunito
                                text-xs font-semibold
                                text-muted
                            "
                        >

                            {activeVariants} of{" "}
                            {product.variants.length}{" "}
                            variants active

                        </p>

                    </div>

                </div>

                {/* Confirmation Description */}

                <p
                    id="product-status-description"
                    className="
                        mt-5
                        font-nunito
                        text-sm font-semibold
                        leading-relaxed
                        text-muted
                    "
                >

                    {isDeactivating
                        ? "This product will be removed from the available menu and billing selection. You can reactivate it at any time."
                        : "This product will become available for ordering again if its category and variants are active."}

                </p>

                {/* Business-wide Warning */}

                <div
                    className="
                        mt-5 flex items-start gap-3
                        rounded-xl
                        border border-amber-100
                        bg-amber-50
                        p-4 text-left
                    "
                >

                    <AlertCircle
                        size={19}
                        className="shrink-0 text-amber-700"
                    />

                    <p
                        className="
                            font-nunito
                            text-xs font-semibold
                            leading-relaxed
                            text-amber-800
                        "
                    >

                        This change applies to all outlets
                        of your business. Product information,
                        prices and variant IDs will be preserved.

                    </p>

                </div>

                {/* No Active Variants Warning */}

                {cannotActivate && (

                    <div
                        role="alert"
                        className="
                            mt-4 flex items-start gap-3
                            rounded-xl
                            border border-red-100
                            bg-red-50
                            p-4 text-left
                            text-tomato
                        "
                    >

                        <AlertCircle
                            size={19}
                            className="shrink-0"
                        />

                        <p className="text-sm font-semibold">

                            Activate at least one product
                            variant before activating this product.

                        </p>

                    </div>

                )}

                {/* Backend Error */}

                {error && (

                    <div
                        role="alert"
                        className="
                            mt-4 flex items-start gap-3
                            rounded-xl
                            border border-red-100
                            bg-red-50
                            p-4 text-left
                            text-tomato
                        "
                    >

                        <AlertCircle
                            size={19}
                            className="shrink-0"
                        />

                        <p className="text-sm font-semibold">
                            {error}
                        </p>

                    </div>

                )}

            </div>

            {/* Dialog Footer */}

            <div
                className="
                    flex items-center gap-3
                    border-t border-border
                    bg-cream/50
                    px-6 py-5
                "
            >

                {/* Cancel Button */}

                <button
                    type="button"
                    onClick={handleClose}
                    disabled={saving}
                    className="
                        flex-1 cursor-pointer
                        rounded-button
                        border border-border
                        bg-white
                        px-4 py-3
                        font-outfit
                        text-sm font-bold
                        text-charcoal
                        transition-colors duration-200
                        hover:bg-cream
                        disabled:cursor-not-allowed
                        disabled:opacity-50
                    "
                >
                    Cancel
                </button>

                {/* Confirm Button */}

                <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={saving || cannotActivate}
                    className={cn(
                        "flex flex-1 cursor-pointer",
                        "items-center justify-center gap-2",
                        "rounded-button",
                        "px-4 py-3",
                        "font-outfit text-sm font-bold",
                        "text-white shadow-md",
                        "transition-all duration-200",
                        "active:scale-95",
                        "disabled:cursor-not-allowed",
                        "disabled:opacity-50",

                        isDeactivating
                            ? "bg-tomato hover:bg-tomato-dark"
                            : "bg-basil hover:bg-green-800"
                    )}
                >

                    {saving ? (

                        <LoaderCircle
                            size={18}
                            className="animate-spin"
                        />

                    ) : (

                        <Power
                            size={18}
                            strokeWidth={2}
                        />

                    )}

                    {saving
                        ? loadingText
                        : buttonText}

                </button>

            </div>

        </dialog>
    );
}