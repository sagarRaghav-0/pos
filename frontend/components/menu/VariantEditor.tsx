"use client";

import {
    AlertCircle,
    IndianRupee,
    Layers3,
    Plus,
    Power,
    Trash2,
} from "lucide-react";

import { cn } from "@/lib/utils";

import {
    isValidPriceInput,
} from "@/lib/currency";

import type {
    VariantFormInput,
} from "@/types/product";

// Unique frontend identifier for each form row

export type VariantRow = VariantFormInput & {
    clientId: string;
};

// Component props

type VariantEditorProps = {
    variants: VariantRow[];
    onChange: (variants: VariantRow[]) => void;
    disabled?: boolean;
};

// Create a new empty variant

export function createVariantRow(
    name = ""
): VariantRow {

    return {
        clientId: crypto.randomUUID(),
        name,
        price: "",
        isActive: true,
    };
}

// Validate all variants before form submission

export function validateVariantRows(
    variants: VariantRow[]
): string | null {

    if (variants.length === 0) {
        return "At least one variant is required.";
    }

    const names = new Set<string>();

    for (const variant of variants) {

        const name = variant.name.trim();

        if (!name) {
            return "Every variant must have a name.";
        }

        if (name.length > 50) {
            return "Variant names cannot exceed 50 characters.";
        }

        const normalizedName = name.toLowerCase();

        if (names.has(normalizedName)) {
            return "Variant names must be unique.";
        }

        names.add(normalizedName);

        if (!isValidPriceInput(variant.price)) {
            return `Enter a valid price for ${name}.`;
        }
    }

    return null;
}

export default function VariantEditor({
    variants,
    onChange,
    disabled = false,
}: VariantEditorProps) {

    // Add a new variant

    function addVariant() {

        if (disabled) return;

        const newVariant = createVariantRow();

        onChange([
            ...variants,
            newVariant,
        ]);
    }

    // Update an individual variant

    function updateVariant(
        clientId: string,
        changes: Partial<
            Pick<
                VariantRow,
                "name" | "price" | "isActive"
            >
        >
    ) {

        if (disabled) return;

        const updatedVariants = variants.map(
            (variant) => {

                if (variant.clientId !== clientId) {
                    return variant;
                }

                return {
                    ...variant,
                    ...changes,
                };
            }
        );

        onChange(updatedVariants);
    }

    // Remove an unsaved variant

    function removeVariant(clientId: string) {

        if (disabled || variants.length <= 1) {
            return;
        }

        const selectedVariant = variants.find(
            (variant) =>
                variant.clientId === clientId
        );

        // Prevent removal of stored variants

        if (!selectedVariant || selectedVariant._id) {
            return;
        }

        const remainingVariants = variants.filter(
            (variant) =>
                variant.clientId !== clientId
        );

        onChange(remainingVariants);
    }

    // Toggle availability

    function toggleVariant(variant: VariantRow) {

        updateVariant(
            variant.clientId,
            {
                isActive: !variant.isActive,
            }
        );
    }

    // Detect duplicate names

    const normalizedNames = variants.map(
        (variant) =>
            variant.name.trim().toLowerCase()
    );

    // Count available variants

    const activeCount = variants.filter(
        (variant) => variant.isActive
    ).length;

    return (

        <section className="space-y-4">

            {/* Section Heading */}

            <div
                className="
                    flex flex-wrap items-center
                    justify-between gap-3
                "
            >

                <div className="flex items-center gap-3">

                    <div
                        className="
                            flex h-10 w-10
                            items-center justify-center
                            rounded-xl
                            bg-tomato-light
                            text-tomato
                        "
                    >

                        <Layers3 size={21} />

                    </div>

                    <div>

                        <h3 className="font-outfit text-base font-bold text-charcoal">

                            Sizes & Pricing

                            <span className="ml-1 text-tomato">
                                *
                            </span>

                        </h3>

                        <p className="text-xs font-semibold text-muted">
                            {activeCount} of {variants.length} active
                        </p>

                    </div>

                </div>

                {/* Add Variant Button */}

                <button
                    type="button"
                    onClick={addVariant}
                    disabled={disabled}
                    className="
                        flex cursor-pointer
                        items-center gap-1.5
                        rounded-button
                        border border-tomato/20
                        bg-tomato-light
                        px-4 py-2.5
                        font-outfit
                        text-sm font-bold
                        text-tomato
                        transition-all duration-200
                        hover:bg-tomato
                        hover:text-white
                        active:scale-95
                        disabled:cursor-not-allowed
                        disabled:opacity-50
                    "
                >

                    <Plus size={17} strokeWidth={2.5} />

                    Add Variant

                </button>

            </div>

            {/* Instructions */}

            <p className="font-nunito text-sm text-muted">

                Use Regular for single-price products or
                add different sizes and prices.

            </p>

            {/* Variant Rows */}

            <div className="space-y-3">

                {variants.map((variant, index) => {

                    const normalizedName =
                        variant.name.trim().toLowerCase();

                    const isDuplicate =
                        normalizedName !== "" &&
                        normalizedNames.filter(
                            (name) => name === normalizedName
                        ).length > 1;

                    const invalidPrice =
                        variant.price !== "" &&
                        !isValidPriceInput(variant.price);

                    const isExisting =
                        Boolean(variant._id);

                    return (

                        <div
                            key={variant.clientId}
                            className={cn(
                                "rounded-2xl border p-4",
                                "transition-colors duration-200",

                                variant.isActive
                                    ? "border-border bg-cream/60"
                                    : "border-stone-200 bg-stone-100"
                            )}
                        >

                            {/* Variant Heading */}

                            <div
                                className="
                                    mb-3 flex items-center
                                    justify-between gap-3
                                "
                            >

                                <div className="flex items-center gap-2">

                                    <span className="font-outfit text-sm font-bold text-charcoal">

                                        Variant {index + 1}

                                    </span>

                                    <span
                                        className={cn(
                                            "inline-flex items-center gap-1",
                                            "rounded-full px-2.5 py-1",
                                            "text-[11px] font-bold",

                                            variant.isActive
                                                ? "bg-green-50 text-basil"
                                                : "bg-red-50 text-tomato"
                                        )}
                                    >

                                        <span className="h-1.5 w-1.5 rounded-full bg-current" />

                                        {variant.isActive
                                            ? "Active"
                                            : "Inactive"}

                                    </span>

                                </div>

                                {/* Variant Actions */}

                                <div className="flex items-center gap-2">

                                    {/* Availability Button */}

                                    <button
                                        type="button"
                                        disabled={disabled}
                                        onClick={() =>
                                            toggleVariant(variant)
                                        }
                                        aria-label={
                                            variant.isActive
                                                ? `Deactivate variant ${index + 1}`
                                                : `Activate variant ${index + 1}`
                                        }
                                        title={
                                            variant.isActive
                                                ? "Deactivate variant"
                                                : "Activate variant"
                                        }
                                        className={cn(
                                            "flex h-9 w-9",
                                            "cursor-pointer",
                                            "items-center justify-center",
                                            "rounded-lg border",
                                            "transition-all duration-200",
                                            "active:scale-95",
                                            "disabled:cursor-not-allowed",
                                            "disabled:opacity-50",

                                            variant.isActive
                                                ? "border-red-100 bg-white text-tomato hover:bg-red-50"
                                                : "border-green-100 bg-white text-basil hover:bg-green-50"
                                        )}
                                    >

                                        <Power size={16} />

                                    </button>

                                    {/* Remove Unsaved Variant */}

                                    {!isExisting &&
                                        variants.length > 1 && (

                                            <button
                                                type="button"
                                                disabled={disabled}
                                                onClick={() =>
                                                    removeVariant(
                                                        variant.clientId
                                                    )
                                                }
                                                aria-label={`Remove variant ${index + 1}`}
                                                title="Remove variant"
                                                className="
                                                    flex h-9 w-9
                                                    cursor-pointer
                                                    items-center justify-center
                                                    rounded-lg
                                                    border border-border
                                                    bg-white text-muted
                                                    transition-all duration-200
                                                    hover:border-tomato
                                                    hover:bg-red-50
                                                    hover:text-tomato
                                                    active:scale-95
                                                    disabled:cursor-not-allowed
                                                    disabled:opacity-50
                                                "
                                            >

                                                <Trash2 size={16} />

                                            </button>

                                        )}

                                </div>

                            </div>

                            {/* Variant Inputs */}

                            <div
                                className="
                                    grid grid-cols-1
                                    gap-4
                                    sm:grid-cols-2
                                "
                            >

                                {/* Variant Name */}

                                <div>

                                    <label
                                        htmlFor={`variant-name-${variant.clientId}`}
                                        className="
                                            mb-2 block
                                            font-nunito
                                            text-sm font-bold
                                            text-charcoal
                                        "
                                    >

                                        Size / Variant Name

                                    </label>

                                    <input
                                        id={`variant-name-${variant.clientId}`}
                                        type="text"
                                        value={variant.name}
                                        onChange={(event) =>
                                            updateVariant(
                                                variant.clientId,
                                                {
                                                    name: event.target.value,
                                                }
                                            )
                                        }
                                        placeholder="e.g. Small"
                                        maxLength={50}
                                        required
                                        disabled={disabled}
                                        autoComplete="off"
                                        aria-invalid={isDuplicate}
                                        className={cn(
                                            "w-full rounded-button",
                                            "border bg-white",
                                            "px-4 py-3",
                                            "font-nunito",
                                            "text-sm font-semibold",
                                            "text-charcoal",
                                            "outline-none",
                                            "transition-all",
                                            "placeholder:text-muted",
                                            "focus:ring-2",
                                            "focus:ring-tomato/10",
                                            "disabled:opacity-60",

                                            isDuplicate
                                                ? "border-tomato"
                                                : "border-border focus:border-tomato"
                                        )}
                                    />

                                    {isDuplicate && (

                                        <p className="mt-1.5 text-xs font-semibold text-tomato">
                                            Duplicate variant name.
                                        </p>

                                    )}

                                </div>

                                {/* Variant Price */}

                                <div>

                                    <label
                                        htmlFor={`variant-price-${variant.clientId}`}
                                        className="
                                            mb-2 block
                                            font-nunito
                                            text-sm font-bold
                                            text-charcoal
                                        "
                                    >

                                        Selling Price

                                    </label>

                                    <div className="relative">

                                        <IndianRupee
                                            size={17}
                                            className="
                                                pointer-events-none
                                                absolute left-4 top-1/2
                                                -translate-y-1/2
                                                text-muted
                                            "
                                        />

                                        <input
                                            id={`variant-price-${variant.clientId}`}
                                            type="text"
                                            inputMode="decimal"
                                            value={variant.price}
                                            onChange={(event) => {

                                                const value =
                                                    event.target.value;

                                                if (
                                                    /^\d*(\.\d{0,2})?$/.test(value)
                                                ) {

                                                    updateVariant(
                                                        variant.clientId,
                                                        {
                                                            price: value,
                                                        }
                                                    );
                                                }
                                            }}
                                            placeholder="0.00"
                                            required
                                            disabled={disabled}
                                            autoComplete="off"
                                            aria-invalid={invalidPrice}
                                            className={cn(
                                                "w-full rounded-button",
                                                "border bg-white",
                                                "py-3 pl-10 pr-4",
                                                "font-outfit",
                                                "text-sm font-semibold",
                                                "text-charcoal",
                                                "outline-none",
                                                "transition-all",
                                                "placeholder:text-muted",
                                                "focus:ring-2",
                                                "focus:ring-tomato/10",
                                                "disabled:opacity-60",

                                                invalidPrice
                                                    ? "border-tomato"
                                                    : "border-border focus:border-tomato"
                                            )}
                                        />

                                    </div>

                                    {invalidPrice && (

                                        <p className="mt-1.5 text-xs font-semibold text-tomato">
                                            Enter a valid selling price.
                                        </p>

                                    )}

                                </div>

                            </div>

                        </div>

                    );
                })}

            </div>

            {/* No Active Variant Warning */}

            {activeCount === 0 && (

                <div
                    role="alert"
                    className="
                        flex items-start gap-3
                        rounded-xl
                        border border-amber-100
                        bg-amber-50
                        p-4 text-amber-800
                    "
                >

                    <AlertCircle
                        size={19}
                        className="mt-0.5 shrink-0"
                    />

                    <p className="font-nunito text-sm font-semibold">

                        This product will be unavailable for billing
                        because all its variants are inactive.

                    </p>

                </div>

            )}

            {/* Existing Variant Information */}

            {variants.some((variant) => variant._id) && (

                <p className="font-nunito text-xs font-semibold text-muted">

                    Existing variants can be deactivated to preserve
                    their references in previous orders.

                </p>

            )}

        </section>
    );
}