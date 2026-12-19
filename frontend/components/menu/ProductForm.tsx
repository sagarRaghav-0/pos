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
    LoaderCircle,
    PackagePlus,
    Pencil,
    Save,
    X,
} from "lucide-react";

import { cn } from "@/lib/utils";

import {
    productApi,
    ProductApiError,
} from "@/lib/productApi";

import {
    paiseToInput,
    rupeesToPaise,
} from "@/lib/currency";

import ProductImagePicker from "./ProductImagePicker";

import VariantEditor, {
    createVariantRow,
    validateVariantRows,
    type VariantRow,
} from "./VariantEditor";

import type { Category } from "@/types/category";

import type {
    CreateProductInput,
    FoodType,
    Product,
    UpdateProductInput,
} from "@/types/product";

// Component props

type ProductFormProps = {
    outletId: string;
    categories: Category[];
    product?: Product | null;
    onClose: () => void;
    onSuccess: (product: Product) => void;
};

// Form state

type FormState = {
    name: string;
    categoryId: string;
    description: string;
    foodType: FoodType;
    preparationTime: string;
    displayOrder: string;
};

// Food type configuration

const foodTypes: {
    value: FoodType;
    label: string;
    color: string;
}[] = [
        {
            value: "VEG",
            label: "Vegetarian",
            color: "bg-green-700",
        },
        {
            value: "NON_VEG",
            label: "Non-Veg",
            color: "bg-red-700",
        },
        {
            value: "EGG",
            label: "Contains Egg",
            color: "bg-amber-600",
        },
    ];

// Shared input styling

const inputClass = `
    w-full rounded-button
    border border-border
    bg-cream px-4 py-3
    font-nunito text-sm
    font-semibold text-charcoal
    outline-none transition-all
    placeholder:text-muted
    focus:border-tomato
    focus:ring-2 focus:ring-tomato/10
    disabled:opacity-60
`;

const labelClass = `
    mb-2 block font-nunito
    text-sm font-bold text-charcoal
`;

// Generate initial form state

function initialForm(
    product: Product | null | undefined,
    categories: Category[]
): FormState {

    return {
        name: product?.name ?? "",

        categoryId:
            product?.categoryId ??
            categories.find(
                (category) => category.isActive
            )?._id ??
            "",

        description: product?.description ?? "",

        foodType: product?.foodType ?? "VEG",

        preparationTime: String(
            product?.preparationTime ?? 0
        ),

        displayOrder: String(
            product?.displayOrder ?? 0
        ),
    };
}

// Validate non-negative integer inputs

function isValidInteger(value: string) {

    return (
        /^\d+$/.test(value) &&
        Number.isSafeInteger(Number(value))
    );
}

export default function ProductForm({
    outletId,
    categories,
    product,
    onClose,
    onSuccess,
}: ProductFormProps) {

    const { getToken } = useAuth();

    const dialogRef =
        useRef<HTMLDialogElement>(null);

    const submittingRef = useRef(false);

    const isEditing = Boolean(product);

    // Product information state

    const [form, setForm] = useState<FormState>(
        () => initialForm(product, categories)
    );

    // Product variants state

    const [variants, setVariants] =
        useState<VariantRow[]>(() => {

            if (product) {

                return product.variants.map(
                    (variant) => ({
                        clientId: variant._id,
                        _id: variant._id,
                        name: variant.name,
                        price: paiseToInput(
                            variant.pricePaise
                        ),
                        isActive: variant.isActive,
                    })
                );
            }

            return [
                createVariantRow("Regular"),
            ];
        });

    // Request states

    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    // Once the details are committed, retry only the image request.
    const [savedDetails, setSavedDetails] = useState<Product | null>(null);
    const [phase, setPhase] = useState<"idle" | "saving" | "uploading">("idle");
    const saving = phase !== "idle";
    const bodyRef = useRef<HTMLDivElement>(null);

    const [error, setError] = useState("");

    const [hasConflict, setHasConflict] =
        useState(false);

    // Open modal

    useEffect(() => {

        const dialog = dialogRef.current;

        if (!dialog) return;

        dialog.showModal();

        return () => {

            if (dialog.open) {
                dialog.close();
            }

        };

    }, []);

    // Available categories

    const availableCategories = categories.filter(
        (category) =>
            category.isActive ||
            category._id === product?.categoryId
    );

    // Generic form update function

    function updateField<K extends keyof FormState>(
        field: K,
        value: FormState[K]
    ) {

        setForm((previous) => ({
            ...previous,
            [field]: value,
        }));
    }

    // Close modal safely

    function closeForm() {

        if (submittingRef.current) return;

        if (savedDetails && !hasConflict) {
            onSuccess(savedDetails);
            return;
        }
        onClose();
    }

    // Validate product information

    function validateForm(): string | null {

        const name = form.name.trim();

        if (name.length < 2 || name.length > 100) {

            return "Product name must contain 2 to 100 characters.";
        }

        if (!form.categoryId) {

            return "Please select a category.";
        }

        const category = categories.find(
            (item) => item._id === form.categoryId
        );

        if (!category) {

            return "Selected category is unavailable.";
        }

        if (
            !category.isActive &&
            category._id !== product?.categoryId
        ) {

            return "Please select an active category.";
        }

        if (form.description.trim().length > 500) {

            return "Description cannot exceed 500 characters.";
        }

        if (!isValidInteger(form.preparationTime)) {

            return "Preparation time must be a non-negative whole number.";
        }

        if (!isValidInteger(form.displayOrder)) {

            return "Display order must be a non-negative whole number.";
        }

        return validateVariantRows(variants);
    }

    function showError(message: string) {
        setError(message);
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }

    async function saveDetails(api: ReturnType<typeof productApi>) {
        const variantFields = (variant: VariantRow) => ({
            name: variant.name.trim(),
            pricePaise: rupeesToPaise(variant.price),
            isActive: variant.isActive,
        });

        const input: CreateProductInput = {
            name: form.name.trim(),
            categoryId: form.categoryId,
            description: form.description.trim(),
            foodType: form.foodType,
            preparationTime: Number(form.preparationTime),
            displayOrder: Number(form.displayOrder),
            variants: variants.map(variantFields),
        };

        if (!product) {
            return (await api.createProduct(input)).data;
        }

        const update: UpdateProductInput = {
            ...input,
            __v: product.__v,
            variants: variants.map((variant) => ({
                ...variantFields(variant),
                ...(variant._id ? { _id: variant._id } : {}),
            })),
        };

        return (await api.updateProduct(product._id, update)).data;
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submittingRef.current || hasConflict) return;

        setError("");
        if (!savedDetails) {
            const validationError = validateForm();
            if (validationError) {
                showError(validationError);
                return;
            }
        } else if (!selectedImage) {
            closeForm();
            return;
        }

        submittingRef.current = true;
        let saved = savedDetails;
        let completed: Product;

        try {
            const api = productApi(outletId, getToken);
            if (!saved) {
                setPhase("saving");
                saved = await saveDetails(api);
            }

            if (selectedImage) {
                setPhase("uploading");
                // Use the server's new version, never the original edit version.
                const response = await api.uploadProductImage(
                    saved._id,
                    selectedImage,
                    saved.__v
                );
                completed = response.data;
            } else {
                completed = saved;
            }
        } catch (cause) {
            const message = cause instanceof Error
                ? cause.message
                : "The request failed.";

            if (saved) {
                setSavedDetails(saved);
                if (cause instanceof ProductApiError && cause.status === 409) {
                    setHasConflict(true);
                    showError("The product changed after saving. Close and refresh the product list before trying another photo.");
                } else {
                    showError(`Photo upload could not be confirmed. ${message} Retry the upload or close to keep the saved details.`);
                }
            } else if (
                cause instanceof ProductApiError &&
                cause.status === 409 &&
                /refresh before editing/i.test(message)
            ) {
                setHasConflict(true);
                showError("This product changed elsewhere. Close, refresh the product list and reopen it before editing.");
            } else {
                showError(message);
            }
            return;
        } finally {
            submittingRef.current = false;
            setPhase("idle");
        }

        onSuccess(completed);
    }

    return (

        <dialog
            ref={dialogRef}
            aria-labelledby="product-form-title"
            onCancel={(event) => {

                event.preventDefault();

                closeForm();
            }}
            className="
                fixed inset-0 m-auto
                w-[calc(100%-2rem)]
                max-w-3xl
                max-h-[90dvh]
                overflow-hidden
                rounded-card
                border border-border
                bg-white text-charcoal
                shadow-2xl
                backdrop:bg-black/60
                backdrop:backdrop-blur-sm
            "
        >

            <form
                onSubmit={handleSubmit}
                className="
                    flex max-h-[90dvh]
                    flex-col
                "
            >

                {/* Modal Header */}

                <header
                    className="
                        flex shrink-0
                        items-center justify-between
                        gap-4
                        border-b border-border
                        bg-white px-5 py-5
                        sm:px-7
                    "
                >

                    <div className="flex items-center gap-4">

                        <div
                            className="
                                flex h-12 w-12 shrink-0
                                items-center justify-center
                                rounded-xl
                                bg-tomato-light
                                text-tomato
                            "
                        >

                            {isEditing
                                ? <Pencil size={23} />
                                : <PackagePlus size={25} />}

                        </div>

                        <div>

                            <h2
                                id="product-form-title"
                                className="
                                    font-anton
                                    text-2xl text-charcoal
                                "
                            >

                                {savedDetails
                                    ? "Product Saved"
                                    : isEditing
                                        ? "Edit Product"
                                        : "Add New Product"}

                            </h2>

                            <p className="mt-1 break-all text-xs text-muted sm:text-sm">

                                {savedDetails
                                    ? `Details saved for ${savedDetails.name}.`
                                    : isEditing
                                        ? "Update your product information."
                                        : "Create a new item for your restaurant menu."}

                            </p>

                        </div>

                    </div>

                    <button
                        type="button"
                        onClick={closeForm}
                        disabled={saving}
                        aria-label="Close product form"
                        className="
                            cursor-pointer rounded-lg
                            p-2 text-muted
                            transition-colors
                            hover:bg-cream
                            hover:text-charcoal
                            disabled:opacity-50
                        "
                    >

                        <X size={23} />

                    </button>

                </header>

                {/* Scrollable Form Body */}

                <div
                    ref={bodyRef}
                    className="
                        min-h-0 flex-1
                        space-y-6
                        overflow-y-auto
                        overscroll-contain
                        px-5 py-6
                        sm:px-7
                    "
                >

                    {/* Error Message */}

                    {error && (

                        <div
                            role="alert"
                            className="
                                flex items-start gap-3
                                rounded-xl
                                border border-red-100
                                bg-red-50 p-4
                                text-tomato
                            "
                        >

                            <AlertCircle
                                size={20}
                                className="shrink-0"
                            />

                            <p className="text-sm font-semibold">
                                {error}
                            </p>

                        </div>

                    )}

                    <ProductImagePicker
                        existingImage={(savedDetails ?? product)?.imageUrl ?? ""}
                        value={selectedImage}
                        onChange={(file) => {
                            setSelectedImage(file);
                            setError("");
                        }}
                        disabled={saving || hasConflict}
                    />

                    {savedDetails && !hasConflict && (
                        <p className="text-sm font-semibold text-muted">
                            Your product is saved. You can choose a different photo
                            or close this window without uploading again.
                        </p>
                    )}

                    {/* Product Information */}

                    <fieldset
                        hidden={Boolean(savedDetails)}
                        disabled={saving || hasConflict || Boolean(savedDetails)}
                        className="space-y-5"
                    >

                        <legend className="mb-4 font-outfit text-lg font-bold">

                            Product Information

                        </legend>

                        <div className="grid gap-5 sm:grid-cols-2">

                            {/* Product Name */}

                            <div>

                                <label
                                    htmlFor="product-name"
                                    className={labelClass}
                                >

                                    Product Name
                                    <span className="ml-1 text-tomato">*</span>

                                </label>

                                <input
                                    id="product-name"
                                    type="text"
                                    value={form.name}
                                    onChange={(event) =>
                                        updateField(
                                            "name",
                                            event.target.value
                                        )
                                    }
                                    placeholder="e.g. Farmhouse Pizza"
                                    minLength={2}
                                    maxLength={100}
                                    required
                                    autoComplete="off"
                                    className={inputClass}
                                />

                            </div>

                            {/* Category */}

                            <div>

                                <label
                                    htmlFor="product-category"
                                    className={labelClass}
                                >

                                    Category
                                    <span className="ml-1 text-tomato">*</span>

                                </label>

                                <select
                                    id="product-category"
                                    value={form.categoryId}
                                    onChange={(event) =>
                                        updateField(
                                            "categoryId",
                                            event.target.value
                                        )
                                    }
                                    required
                                    className={inputClass}
                                >

                                    <option value="">
                                        Select Category
                                    </option>

                                    {availableCategories.map(
                                        (category) => (

                                            <option
                                                key={category._id}
                                                value={category._id}
                                            >

                                                {category.name}

                                                {!category.isActive
                                                    ? " (Inactive)"
                                                    : ""}

                                            </option>

                                        )
                                    )}

                                </select>

                            </div>

                        </div>

                        {availableCategories.length === 0 && (

                            <p className="text-sm font-semibold text-tomato">

                                Create an active category before adding a product.

                            </p>

                        )}

                        {/* Description */}

                        <div>

                            <label
                                htmlFor="product-description"
                                className={labelClass}
                            >

                                Description

                            </label>

                            <textarea
                                id="product-description"
                                value={form.description}
                                onChange={(event) =>
                                    updateField(
                                        "description",
                                        event.target.value
                                    )
                                }
                                placeholder="Describe your product..."
                                rows={3}
                                maxLength={500}
                                className={cn(
                                    inputClass,
                                    "resize-y"
                                )}
                            />

                            <p className="mt-1 text-right text-xs text-muted">

                                {form.description.length}/500

                            </p>

                        </div>

                        {/* Food Classification */}

                        <fieldset>

                            <legend className={labelClass}>

                                Food Type
                                <span className="ml-1 text-tomato">*</span>

                            </legend>

                            <div className="grid gap-3 sm:grid-cols-3">

                                {foodTypes.map((item) => (

                                    <label
                                        key={item.value}
                                        className={cn(
                                            "flex cursor-pointer",
                                            "items-center gap-3",
                                            "rounded-button",
                                            "border px-4 py-3",
                                            "text-sm font-bold",
                                            "transition-all",
                                            "focus-within:ring-2",
                                            "focus-within:ring-tomato/20",

                                            form.foodType === item.value
                                                ? "border-tomato bg-tomato-light text-charcoal"
                                                : "border-border bg-cream text-muted"
                                        )}
                                    >

                                        <input
                                            type="radio"
                                            name="food-type"
                                            value={item.value}
                                            checked={
                                                form.foodType === item.value
                                            }
                                            onChange={() =>
                                                updateField(
                                                    "foodType",
                                                    item.value
                                                )
                                            }
                                            className="sr-only"
                                        />

                                        <span
                                            className={cn(
                                                "h-3 w-3 shrink-0 rounded-full",
                                                item.color
                                            )}
                                        />

                                        {item.label}

                                    </label>

                                ))}

                            </div>

                        </fieldset>

                        {/* Preparation Time and Display Order */}

                        <div className="grid gap-5 sm:grid-cols-2">

                            <div>

                                <label
                                    htmlFor="preparation-time"
                                    className={labelClass}
                                >

                                    Preparation Time (min)

                                </label>

                                <input
                                    id="preparation-time"
                                    type="number"
                                    min={0}
                                    step={1}
                                    required
                                    value={form.preparationTime}
                                    onChange={(event) =>
                                        updateField(
                                            "preparationTime",
                                            event.target.value
                                        )
                                    }
                                    className={inputClass}
                                />

                                <p className="mt-1.5 text-xs text-muted">

                                    Estimated kitchen preparation time.

                                </p>

                            </div>

                            <div>

                                <label
                                    htmlFor="display-order"
                                    className={labelClass}
                                >

                                    Display Order

                                </label>

                                <input
                                    id="display-order"
                                    type="number"
                                    min={0}
                                    step={1}
                                    required
                                    value={form.displayOrder}
                                    onChange={(event) =>
                                        updateField(
                                            "displayOrder",
                                            event.target.value
                                        )
                                    }
                                    className={inputClass}
                                />

                                <p className="mt-1.5 text-xs text-muted">

                                    Lower numbers appear first when sorted by display order.

                                </p>

                            </div>

                        </div>

                    </fieldset>

                    {/* Section Divider */}

                    {!savedDetails && (
                        <>
                            <div className="border-t border-border" />
                            <VariantEditor
                                variants={variants}
                                onChange={setVariants}
                                disabled={saving || hasConflict}
                            />
                        </>
                    )}

                </div>

                {/* Modal Footer */}

                <footer
                    className="
                        flex shrink-0 flex-wrap
                        items-center justify-end
                        gap-3
                        border-t border-border
                        bg-white px-5 py-5
                        sm:px-7
                    "
                >

                    <button
                        type="button"
                        onClick={closeForm}
                        disabled={saving}
                        className="
                            cursor-pointer
                            rounded-button
                            border border-border
                            bg-white px-5 py-3
                            font-outfit text-sm
                            font-bold text-charcoal
                            transition-colors
                            hover:bg-cream
                            disabled:opacity-50
                        "
                    >

                        {savedDetails || hasConflict ? "Close" : "Cancel"}

                    </button>

                    <button
                        type="submit"
                        disabled={
                            saving ||
                            hasConflict ||
                            (savedDetails ? !selectedImage : availableCategories.length === 0)
                        }
                        className="
                            flex cursor-pointer
                            items-center justify-center
                            gap-2 rounded-button
                            bg-tomato px-6 py-3
                            font-outfit text-sm
                            font-bold text-white
                            shadow-button
                            transition-all duration-200
                            hover:bg-tomato-dark
                            active:scale-95
                            disabled:cursor-not-allowed
                            disabled:opacity-50
                        "
                    >

                        {saving
                            ? (
                                <LoaderCircle
                                    size={18}
                                    className="animate-spin"
                                />
                            )
                            : <Save size={18} />}

                        <span aria-live="polite">
                            {phase === "uploading" ? "Uploading photo…"
                                : phase === "saving" ? "Saving…"
                                    : hasConflict ? "Refresh required"
                                        : savedDetails ? "Retry Upload"
                                            : isEditing ? "Save Changes"
                                                : "Create Product"}
                        </span>

                    </button>

                </footer>

            </form>

        </dialog>
    );
}