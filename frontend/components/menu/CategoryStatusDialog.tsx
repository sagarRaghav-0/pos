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
    Power,
    X,
} from "lucide-react";

import { categoryApi } from "@/lib/categoryApi";

import type { Category } from "@/types/category";

import { cn } from "@/lib/utils";

// Component props

type CategoryStatusDialogProps = {
    outletId: string;
    category: Category;
    onClose: () => void;
    onSuccess: () => void;
};

export default function CategoryStatusDialog({
    outletId,
    category,
    onClose,
    onSuccess,
}: CategoryStatusDialogProps) {

    const { getToken } = useAuth();

    const dialogRef = useRef<HTMLDialogElement>(null);

    // Request states

    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    // Determine which action to perform

    const isDeactivating = category.isActive;

    // Dynamic dialog content

    const title = isDeactivating
        ? "Deactivate Category?"
        : "Activate Category?";

    const buttonText = isDeactivating
        ? "Deactivate"
        : "Activate";

    const loadingText = isDeactivating
        ? "Deactivating..."
        : "Activating...";

    // Open dialog on mount

    useEffect(() => {

        const dialog = dialogRef.current;

        if (!dialog) return;

        dialog.showModal();

        return () => {
            dialog.close();
        };

    }, []);

    // Close dialog

    function handleClose() {

        if (saving) return;

        onClose();
    }

    // Confirm category status change

    async function handleConfirm() {

        if (saving) return;

        setSaving(true);

        setError("");

        try {

            const api = categoryApi(
                outletId,
                getToken
            );

            if (isDeactivating) {

                await api.deactivateCategory(
                    category._id
                );

            } else {

                await api.activateCategory(
                    category._id
                );

            }

            // Notify parent after successful request

            onSuccess();

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : "Unable to update category status."
            );

        } finally {

            setSaving(false);

        }
    }

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="category-status-title"
            aria-describedby="category-status-description"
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

                {/* Title */}

                <h2
                    id="category-status-title"
                    className="
                        font-anton
                        text-3xl
                        text-charcoal
                    "
                >
                    {title}
                </h2>

                {/* Category Name */}

                <div
                    className="
                        mx-auto mt-5
                        rounded-xl
                        border border-border
                        bg-cream
                        px-5 py-4
                    "
                >

                    <p className="text-xs font-bold uppercase tracking-wider text-muted">
                        Category
                    </p>

                    <p
                        className="
                            mt-1 wrap-break-word
                            font-outfit
                            text-xl font-bold
                            text-charcoal
                        "
                    >
                        {category.name}
                    </p>

                </div>

                {/* Confirmation Description */}

                <p
                    id="category-status-description"
                    className="
                        mt-5
                        font-nunito
                        text-sm font-semibold
                        leading-relaxed
                        text-muted
                    "
                >

                    {isDeactivating
                        ? "This category will be removed from active category lists. You can reactivate it at any time."
                        : "This category will become available in active category lists again."}

                </p>

                {/* Business-wide Notice */}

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
                        className="mt-0.5 shrink-0 text-amber-700"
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
                        of your business. Existing category
                        records will be preserved.
                    </p>

                </div>

                {/* Error Message */}

                {error && (

                    <div
                        role="alert"
                        className="
                            mt-5 flex items-start gap-3
                            rounded-xl
                            border border-red-100
                            bg-red-50
                            p-4 text-left
                            text-sm font-semibold
                            text-tomato
                        "
                    >

                        <AlertCircle
                            size={19}
                            className="mt-0.5 shrink-0"
                        />

                        <p>{error}</p>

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
                    disabled={saving}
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
                        "disabled:opacity-60",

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

                        <Power size={18} />

                    )}

                    {saving
                        ? loadingText
                        : buttonText}

                </button>

            </div>

        </dialog>
    );
}