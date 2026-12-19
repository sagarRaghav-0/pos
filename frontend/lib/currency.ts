// Indian currency formatting utilities

// Reusable Indian number formatter

const indianNumberFormatter = new Intl.NumberFormat(
    "en-IN",
    {
        useGrouping: true,
        maximumFractionDigits: 0,
    }
);

// Validate stored paise values

export function isValidPaise(
    value: unknown
): value is number {

    return (
        typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 0
    );
}

// Validate rupee input

export function isValidPriceInput(
    value: string
): boolean {

    const trimmed = value.trim();

    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
        return false;
    }

    const [rupees, decimal = ""] = trimmed.split(".");

    const paise = Number(
        rupees + decimal.padEnd(2, "0")
    );

    return isValidPaise(paise);
}

// Convert rupee input into integer paise

export function rupeesToPaise(
    value: string
): number {

    const trimmed = value.trim();

    if (!isValidPriceInput(trimmed)) {

        throw new Error(
            "Enter a valid amount with up to two decimal places."
        );
    }

    const [rupees, decimal = ""] = trimmed.split(".");

    const paise = decimal.padEnd(2, "0");

    return Number(rupees + paise);
}

// Convert stored paise into a rupee input string

export function paiseToInput(
    amount: number
): string {

    if (!isValidPaise(amount)) {

        throw new Error(
            "Invalid amount in paise."
        );
    }

    const rupees = Math.floor(amount / 100);

    const paise = amount % 100;

    if (paise === 0) {
        return String(rupees);
    }

    return `${rupees}.${String(paise).padStart(2, "0")}`;
}

// Format paise into Indian currency

export function formatCurrency(
    amount: number,
    showDecimals = false
): string {

    if (!isValidPaise(amount)) {

        throw new Error(
            "Invalid currency amount."
        );
    }

    const rupees = Math.floor(amount / 100);

    const paise = amount % 100;

    const formattedRupees =
        indianNumberFormatter.format(rupees);

    if (paise === 0 && !showDecimals) {

        return `₹${formattedRupees}`;
    }

    const formattedPaise =
        String(paise).padStart(2, "0");

    return `₹${formattedRupees}.${formattedPaise}`;
}

// Format product variant price range

export function formatPriceRange(
    prices: readonly number[]
): string {

    if (prices.length === 0) {
        return "Unavailable";
    }

    if (!prices.every(isValidPaise)) {

        throw new Error(
            "Invalid product price."
        );
    }

    const minimumPrice = Math.min(...prices);

    const maximumPrice = Math.max(...prices);

    if (minimumPrice === maximumPrice) {

        return formatCurrency(minimumPrice);
    }

    return `${formatCurrency(minimumPrice)} – ${formatCurrency(maximumPrice)}`;
}