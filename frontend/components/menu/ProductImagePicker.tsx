"use client";

import Image from "next/image";

import {
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type DragEvent,
} from "react";

import {
    AlertCircle,
    CheckCircle2,
    ImagePlus,
    RefreshCw,
    UploadCloud,
    X,
} from "lucide-react";

import { cn } from "@/lib/utils";

// Component properties

type ProductImagePickerProps = {
    existingImage?: string;
    value: File | null;
    onChange: (file: File | null) => void;
    disabled?: boolean;
};

// Image configuration

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
];

// Format file size

function formatFileSize(bytes: number) {
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Local image preview

function LocalPreview({ file }: { file: File }) {
    const imageRef = useRef<HTMLImageElement>(null);

    useEffect(() => {
        const url = URL.createObjectURL(file);

        const image = imageRef.current;

        if (image) {
            image.src = url;
        }

        return () => {
            URL.revokeObjectURL(url);
        };
    }, [file]);

    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            ref={imageRef}
            alt="Selected product preview"
            className="absolute inset-0 h-full w-full object-cover"
        />
    );
}

// Main component

export default function ProductImagePicker({
    existingImage = "",
    value,
    onChange,
    disabled = false,
}: ProductImagePickerProps) {

    const inputRef = useRef<HTMLInputElement>(null);

    const [dragging, setDragging] = useState(false);

    const [error, setError] = useState("");

    const hasImage = Boolean(value || existingImage);

    // Validate selected image

    function selectFile(file: File) {
        if (disabled) return;

        setError("");

        if (!ALLOWED_TYPES.includes(file.type)) {
            setError(
                "Only JPG, JPEG, PNG and WebP images are allowed."
            );

            return;
        }

        if (file.size === 0) {
            setError("The selected file is empty.");

            return;
        }

        if (file.size > MAX_FILE_SIZE) {
            setError("Image size must not exceed 5 MB.");

            return;
        }

        onChange(file);
    }

    // Browse files

    function openFilePicker() {
        if (disabled) return;

        inputRef.current?.click();
    }

    // Handle file input

    function handleFileChange(
        event: ChangeEvent<HTMLInputElement>
    ) {
        const file = event.target.files?.[0];

        if (file) {
            selectFile(file);
        }

        // Allow selecting the same file again
        event.target.value = "";
    }

    // Handle drag over

    function handleDragOver(
        event: DragEvent<HTMLDivElement>
    ) {
        event.preventDefault();

        if (disabled) return;

        setDragging(true);
    }

    // Handle drag leave

    function handleDragLeave(
        event: DragEvent<HTMLDivElement>
    ) {
        event.preventDefault();

        if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
        ) {
            return;
        }

        setDragging(false);
    }

    // Handle dropped files

    function handleDrop(
        event: DragEvent<HTMLDivElement>
    ) {
        event.preventDefault();

        setDragging(false);

        if (disabled) return;

        const files = event.dataTransfer.files;

        if (files.length !== 1) {
            setError("Please select only one image.");

            return;
        }

        selectFile(files[0]);
    }

    // Cancel current selection

    function clearSelection() {
        if (disabled) return;

        onChange(null);

        setError("");
    }

    return (
        <div className="space-y-3">

            {/* Label */}

            <div className="flex items-center justify-between">

                <div className="flex items-center gap-2">

                    <ImagePlus
                        size={18}
                        className="text-tomato"
                    />

                    <p className="font-nunito text-sm font-bold text-charcoal">
                        Product Image
                    </p>

                </div>

                <span className="text-xs font-semibold text-muted">
                    Optional
                </span>

            </div>

            {/* Hidden file input */}

            <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                disabled={disabled}
                aria-label="Choose product image"
                className="hidden"
            />

            {/* Upload area */}

            <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                    "relative overflow-hidden",
                    "rounded-card border-2 border-dashed",
                    "transition-all duration-200",

                    dragging
                        ? "border-tomato bg-tomato-light"
                        : "border-border bg-cream",

                    !disabled && "hover:border-tomato",

                    disabled && "opacity-60"
                )}
            >

                {hasImage ? (

                    <>

                        {/* Image preview */}

                        <div className="relative aspect-[8/5] w-full overflow-hidden">

                            {value ? (

                                <LocalPreview file={value} />

                            ) : (

                                <Image
                                    src={existingImage}
                                    alt="Current product"
                                    fill
                                    unoptimized
                                    className="object-cover"
                                />

                            )}

                            {/* Bottom gradient */}

                            <div
                                className="
                                    pointer-events-none
                                    absolute inset-0
                                    bg-gradient-to-t
                                    from-black/50
                                    via-transparent
                                    to-transparent
                                "
                            />

                            {/* Image status */}

                            <div
                                className="
                                    absolute left-3 top-3
                                    flex items-center gap-1.5
                                    rounded-full
                                    bg-white/95
                                    px-3 py-1.5
                                    text-xs font-bold
                                    text-basil
                                    shadow-sm
                                "
                            >

                                <CheckCircle2 size={14} />

                                {value
                                    ? "New Image Selected"
                                    : "Current Image"}

                            </div>

                            {/* Cancel selection */}

                            {value && (

                                <button
                                    type="button"
                                    onClick={clearSelection}
                                    disabled={disabled}
                                    aria-label="Cancel image selection"
                                    title="Cancel image selection"
                                    className="
                                        absolute right-3 top-3
                                        flex h-9 w-9
                                        items-center justify-center
                                        rounded-full
                                        bg-white
                                        text-charcoal
                                        shadow-sm
                                        transition-colors
                                        hover:bg-tomato
                                        hover:text-white
                                        disabled:cursor-not-allowed
                                    "
                                >

                                    <X size={18} />

                                </button>

                            )}

                            {/* Replace image button */}

                            <div className="absolute bottom-4 left-4 right-4">

                                <button
                                    type="button"
                                    onClick={openFilePicker}
                                    disabled={disabled}
                                    className="
                                        flex items-center justify-center
                                        gap-2
                                        rounded-button
                                        bg-white
                                        px-4 py-2.5
                                        font-outfit
                                        text-sm font-bold
                                        text-charcoal
                                        shadow-sm
                                        transition-all
                                        hover:bg-tomato
                                        hover:text-white
                                        active:scale-95
                                        disabled:cursor-not-allowed
                                    "
                                >

                                    <RefreshCw size={16} />

                                    Replace Image

                                </button>

                            </div>

                        </div>

                    </>

                ) : (

                    /* Empty upload area */

                    <button
                        type="button"
                        onClick={openFilePicker}
                        disabled={disabled}
                        className="
                            flex min-h-52 w-full
                            flex-col items-center justify-center
                            gap-4
                            px-5 py-8
                            text-center
                            disabled:cursor-not-allowed
                        "
                    >

                        <div
                            className={cn(
                                "flex h-16 w-16",
                                "items-center justify-center",
                                "rounded-2xl",
                                "transition-all duration-200",

                                dragging
                                    ? "scale-110 bg-tomato text-white"
                                    : "bg-tomato-light text-tomato"
                            )}
                        >

                            <UploadCloud
                                size={32}
                                strokeWidth={1.8}
                            />

                        </div>

                        <div className="space-y-1">

                            <p className="font-outfit text-base font-bold text-charcoal">

                                {dragging
                                    ? "Drop your image here"
                                    : "Upload Product Image"}

                            </p>

                            <p className="font-nunito text-sm text-muted">

                                Drag and drop or{" "}

                                <span className="font-bold text-tomato">
                                    browse files
                                </span>

                            </p>

                        </div>

                        <div className="flex flex-wrap justify-center gap-2">

                            {["JPG", "PNG", "WEBP"].map(
                                (format) => (

                                    <span
                                        key={format}
                                        className="
                                            rounded-md
                                            border border-border
                                            bg-white
                                            px-2.5 py-1
                                            text-[11px] font-bold
                                            text-muted
                                        "
                                    >

                                        {format}

                                    </span>

                                )
                            )}

                        </div>

                    </button>

                )}

                {/* Drag overlay */}

                {dragging && hasImage && (

                    <div
                        className="
                            pointer-events-none
                            absolute inset-0
                            flex flex-col
                            items-center justify-center
                            gap-3
                            bg-charcoal/75
                            text-white
                            backdrop-blur-sm
                        "
                    >

                        <UploadCloud size={40} />

                        <p className="font-outfit font-bold">
                            Drop to replace image
                        </p>

                    </div>

                )}

            </div>

            {/* Selected file information */}

            {value && (

                <div
                    className="
                        flex items-center justify-between
                        gap-3
                        rounded-button
                        border border-green-100
                        bg-green-50
                        px-4 py-3
                    "
                >

                    <div className="flex min-w-0 items-center gap-2">

                        <CheckCircle2
                            size={17}
                            className="shrink-0 text-basil"
                        />

                        <p className="truncate text-sm font-bold text-basil">
                            {value.name}
                        </p>

                    </div>

                    <span className="shrink-0 text-xs font-bold text-basil">
                        {formatFileSize(value.size)}
                    </span>

                </div>

            )}

            {/* Validation error */}

            {error && (

                <div
                    role="alert"
                    className="
                        flex items-start gap-2
                        rounded-button
                        bg-tomato-light
                        px-4 py-3
                        text-sm font-semibold
                        text-tomato
                    "
                >

                    <AlertCircle
                        size={17}
                        className="mt-0.5 shrink-0"
                    />

                    {error}

                </div>

            )}

            {/* Upload guidelines */}

            <div className="flex flex-wrap justify-between gap-1">

                <p className="text-xs font-semibold text-muted">
                    Maximum file size: 5 MB
                </p>

                <p className="text-xs font-semibold text-muted">
                    Recommended: 960 × 600 px
                </p>

            </div>

        </div>
    );
}