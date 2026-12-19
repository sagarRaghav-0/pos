"use client";

import { useAuth } from "@clerk/nextjs";

import {
    useEffect,
    useRef,
    useState,
    type FormEvent,
} from "react";

import {
    AlertCircle,
    Layers3,
    LoaderCircle,
    Plus,
    Save,
    X,
} from "lucide-react";

import { categoryApi } from "@/lib/categoryApi";

import type {
    Category,
    CreateCategoryInput,
} from "@/types/category";

// Component props

type CategoryFormProps = {
    outletId: string;
    category?: Category;
    onClose: () => void;
    onSuccess: () => void;
};

export default function CategoryForm({
    outletId,
    category,
    onClose,
    onSuccess,
}: CategoryFormProps) {

    const { getToken } = useAuth();

    const dialogRef = useRef<HTMLDialogElement>(null);

    // Determine form mode

    const isEditing = Boolean(category);

    // Form states

    const [name, setName] = useState(
        category?.name ?? ""
    );

    const [description, setDescription] = useState(
        category?.description ?? ""
    );

    const [displayOrder, setDisplayOrder] = useState(
        String(category?.displayOrder ?? 0)
    );

    // Request states

    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    // Open modal when component mounts

    useEffect(() => {

        const dialog = dialogRef.current;

        if (!dialog) return;

        dialog.showModal();

        return () => {
            dialog.close();
        };

    }, []);

    // Handle modal closing

    function handleClose() {

        if (saving) return;

        onClose();
    }

    // Handle form submission

    async function handleSubmit(
        event: FormEvent<HTMLFormElement>
    ) {

        event.preventDefault();

        if (saving) return;

        setError("");

        const cleanName = name.trim();

        const cleanDescription = description.trim();

        const order = Number(displayOrder);

        // Validate category name

        if (cleanName.length < 2) {
            setError(
                "Category name must contain at least 2 characters."
            );
            return;
        }

        if (cleanName.length > 50) {
            setError(
                "Category name cannot exceed 50 characters."
            );
            return;
        }

        // Validate description

        if (cleanDescription.length > 250) {
            setError(
                "Description cannot exceed 250 characters."
            );
            return;
        }

        // Validate display order

        if (
            displayOrder.trim() === "" ||
            !Number.isSafeInteger(order) ||
            order < 0
        ) {
            setError(
                "Display order must be a non-negative whole number."
            );
            return;
        }

        // Prepare request body

        const input: CreateCategoryInput = {
            name: cleanName,
            description: cleanDescription,
            displayOrder: order,
        };

        try {

            setSaving(true);

            const api = categoryApi(
                outletId,
                getToken
            );

            // Update existing category

            if (category) {

                await api.updateCategory(
                    category._id,
                    input
                );

            } else {

                // Create new category

                await api.createCategory(input);

            }

            // Notify parent component

            onSuccess();

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : "Unable to save category."
            );

        } finally {

            setSaving(false);

        }
    }

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="category-form-title"
            onCancel={(event) => {
                event.preventDefault();
                handleClose();
            }}
            className="
                fixed inset-0
                m-auto
                max-h-[90dvh]
                w-[calc(100%-2rem)]
                max-w-lg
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

            {/* Modal Header */}

            <div
                className="
                    flex items-center justify-between
                    gap-4
                    border-b border-border
                    px-6 py-5
                "
            >

                <div className="flex items-center gap-4">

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

                        <Layers3 size={24} />

                    </div>

                    <div>

                        <h2
                            id="category-form-title"
                            className="
                                font-anton
                                text-2xl
                                text-charcoal
                            "
                        >

                            {isEditing
                                ? "Edit Category"
                                : "Add Category"}

                        </h2>

                        <p className="mt-1 text-sm text-muted">

                            {isEditing
                                ? "Update your category details."
                                : "Create a new menu category."}

                        </p>

                    </div>

                </div>

                {/* Close Button */}

                <button
                    type="button"
                    aria-label="Close category form"
                    onClick={handleClose}
                    disabled={saving}
                    className="
                        flex h-9 w-9
                        shrink-0 cursor-pointer
                        items-center justify-center
                        rounded-full
                        bg-cream
                        text-muted
                        transition-colors
                        hover:bg-tomato-light
                        hover:text-tomato
                        disabled:cursor-not-allowed
                        disabled:opacity-50
                    "
                >

                    <X size={20} />

                </button>

            </div>

            {/* Category Form */}

            <form onSubmit={handleSubmit}>

                <div className="space-y-6 p-6">

                    {/* Category Name */}

                    <div>

                        <label
                            htmlFor="category-name"
                            className="
                                mb-2 block
                                font-nunito
                                text-sm font-bold
                                text-charcoal
                            "
                        >

                            Category Name

                            <span className="ml-1 text-tomato">
                                *
                            </span>

                        </label>

                        <input
                            id="category-name"
                            type="text"
                            value={name}
                            onChange={(event) =>
                                setName(event.target.value)
                            }
                            placeholder="e.g. Pizza, Beverages, Desserts"
                            required
                            minLength={2}
                            maxLength={50}
                            disabled={saving}
                            autoComplete="off"
                            className="
                                w-full
                                rounded-button
                                border border-border
                                bg-cream
                                px-4 py-3
                                font-nunito
                                text-sm font-semibold
                                text-charcoal
                                outline-none
                                transition-all
                                placeholder:text-muted
                                focus:border-tomato
                                focus:ring-2
                                focus:ring-tomato/10
                                disabled:opacity-60
                            "
                        />

                        <p className="mt-1.5 text-right text-xs text-muted">
                            {name.length}/50
                        </p>

                    </div>

                    {/* Description */}

                    <div>

                        <label
                            htmlFor="category-description"
                            className="
                                mb-2 block
                                font-nunito
                                text-sm font-bold
                                text-charcoal
                            "
                        >

                            Description

                            <span className="ml-2 font-normal text-muted">
                                (Optional)
                            </span>

                        </label>

                        <textarea
                            id="category-description"
                            value={description}
                            onChange={(event) =>
                                setDescription(event.target.value)
                            }
                            placeholder="Describe this menu category..."
                            rows={4}
                            maxLength={250}
                            disabled={saving}
                            className="
                                w-full resize-none
                                rounded-button
                                border border-border
                                bg-cream
                                px-4 py-3
                                font-nunito
                                text-sm font-semibold
                                text-charcoal
                                outline-none
                                transition-all
                                placeholder:text-muted
                                focus:border-tomato
                                focus:ring-2
                                focus:ring-tomato/10
                                disabled:opacity-60
                            "
                        />

                        <p className="mt-1 text-right text-xs text-muted">
                            {description.length}/250
                        </p>

                    </div>

                    {/* Display Order */}

                    <div>

                        <label
                            htmlFor="category-order"
                            className="
                                mb-2 block
                                font-nunito
                                text-sm font-bold
                                text-charcoal
                            "
                        >

                            Display Order

                            <span className="ml-1 text-tomato">
                                *
                            </span>

                        </label>

                        <input
                            id="category-order"
                            type="number"
                            min={0}
                            step={1}
                            required
                            value={displayOrder}
                            onChange={(event) =>
                                setDisplayOrder(event.target.value)
                            }
                            disabled={saving}
                            className="
                                w-full
                                rounded-button
                                border border-border
                                bg-cream
                                px-4 py-3
                                font-nunito
                                text-sm font-semibold
                                text-charcoal
                                outline-none
                                transition-all
                                focus:border-tomato
                                focus:ring-2
                                focus:ring-tomato/10
                                disabled:opacity-60
                            "
                        />

                        <p className="mt-2 text-xs text-muted">
                            Categories with lower numbers appear first.
                        </p>

                    </div>

                    {/* Business-wide notice */}

                    <p className="rounded-xl bg-cream p-3 text-xs font-semibold text-muted">
                        This category is shared across all outlets
                        of your business.
                    </p>

                    {/* Error Message */}

                    {error && (

                        <div
                            role="alert"
                            className="
                                flex items-start gap-3
                                rounded-xl
                                border border-red-100
                                bg-red-50
                                p-4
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

                {/* Modal Footer */}

                <div
                    className="
                        flex items-center justify-end
                        gap-3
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
                            cursor-pointer
                            rounded-button
                            border border-border
                            bg-white
                            px-5 py-3
                            font-outfit
                            text-sm font-bold
                            text-charcoal
                            transition-colors
                            hover:bg-cream
                            disabled:cursor-not-allowed
                            disabled:opacity-50
                        "
                    >

                        Cancel

                    </button>

                    {/* Submit Button */}

                    <button
                        type="submit"
                        disabled={saving}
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

                        {saving ? (

                            <LoaderCircle
                                size={18}
                                className="animate-spin"
                            />

                        ) : isEditing ? (

                            <Save size={18} />

                        ) : (

                            <Plus size={18} />

                        )}

                        {saving
                            ? "Saving..."
                            : isEditing
                                ? "Save Changes"
                                : "Create Category"}

                    </button>

                </div>

            </form>

        </dialog>
    );
}