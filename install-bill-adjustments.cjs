const fs = require("node:fs");
const file = "frontend/components/pos/PosContent.tsx";
const helpers = `type DraftAdjustments = {
    discountMode: "Percent" | "Fixed";
    discount: string;
    taxMode: "Off" | "Added" | "Included";
    rate: string;
};
const noAdjustments: DraftAdjustments = { discountMode: "Percent", discount: "", taxMode: "Off", rate: "" };

// Order-wide rounding to the nearest paise, with halves rounded up.
function portionOf(value: number, numerator: number, denominator: number) {
    const d = BigInt(denominator);
    return Number((BigInt(value) * BigInt(numerator) + d / BigInt(2)) / d);
}

function draftTotals(subtotal: number, fee: number | null, settings: DraftAdjustments) {
    if (!Number.isSafeInteger(subtotal) || subtotal < 0) return { error: "Check item amounts." };
    const discountInput = deliveryPaise(settings.discount);
    const percentage = settings.discountMode === "Percent";
    if (discountInput === null || discountInput > (percentage ? 10000 : subtotal)) {
        return { error: percentage ? "Enter a discount from 0 to 100% with up to two decimals."
            : "Enter a non-negative discount up to the subtotal with up to two decimals." };
    }
    const discount = percentage ? portionOf(subtotal, discountInput, 10000) : discountInput;
    const net = subtotal - discount;
    const rate = settings.taxMode === "Off" ? 0 : deliveryPaise(settings.rate);
    if (rate === null || rate > 10000 || (settings.taxMode !== "Off" && !settings.rate.trim())) {
        return { error: "Enter a tax rate from 0 to 100% with up to two decimals." };
    }
    const included = settings.taxMode === "Included";
    const tax = portionOf(net, rate, included ? 10000 + rate : 10000);
    if (fee === null) return { error: "Check the delivery charge." };
    const payable = net + (included ? 0 : tax) + fee;
    if (!Number.isSafeInteger(payable)) return { error: "Order amount is too large." };
    return { discount, tax, payable };
}

`;
const state = `const [adjustments, setAdjustments] = useState<DraftAdjustments>(noAdjustments);
    const bill = draftTotals(subtotal, cart.length ? fee : 0, adjustments);
    const amount = bill.payable ?? null;`;
const panel = `{cart.length > 0 && <details className="mb-4 rounded-xl border border-border p-3">
                    <summary className="cursor-pointer text-sm font-bold">Discount &amp; tax</summary>
                    <div className={s.fulfilment}>
                        <div className={s.modeChoice} role="group" aria-label="Discount type">
                            {(["Percent", "Fixed"] as const).map(kind =>
                                <button type="button" key={kind} aria-pressed={adjustments.discountMode === kind}
                                    onClick={() => setAdjustments(old => old.discountMode === kind ? old :
                                        { ...old, discountMode: kind, discount: "" })}>
                                    {kind === "Percent" ? "Percent (%)" : "Fixed (₹)"}
                                </button>)}
                        </div>
                        <label>Discount ({adjustments.discountMode === "Percent" ? "%" : "₹"})
                            <input aria-label="Discount value" inputMode="decimal" placeholder="0" autoComplete="off"
                                value={adjustments.discount} onChange={e => setAdjustments({ ...adjustments, discount: e.target.value })} />
                        </label>
                        <span className="text-sm font-bold">Tax on discounted items</span>
                        <div className={s.modeChoice} role="group" aria-label="Tax mode">
                            {(["Off", "Added", "Included"] as const).map(kind =>
                                <button type="button" key={kind} aria-pressed={adjustments.taxMode === kind}
                                    onClick={() => setAdjustments(old => ({ ...old, taxMode: kind, rate: kind === "Off" ? "" : old.rate }))}>
                                    {kind}
                                </button>)}
                        </div>
                        {adjustments.taxMode !== "Off" && <label>Tax rate (%)
                            <input aria-label="Tax rate" inputMode="decimal" autoComplete="off" placeholder="Enter rate"
                                value={adjustments.rate} onChange={e => setAdjustments({ ...adjustments, rate: e.target.value })} />
                        </label>}
                        <p>Delivery is separate. Included tax is already in the price. Added tax increases the total.</p>
                        <button type="button" className={s.clearDetails} onClick={() => setAdjustments(noAdjustments)}>Reset discount and tax</button>
                    </div>
                </details>}
                <div className={s.summary}>
                    <div className={s.row}><strong>Subtotal</strong><b>{money(subtotal)}</b></div>
                    {bill.error && <p role="alert"><strong className="text-tomato">{bill.error}</strong></p>}
                    {bill.discount != null && bill.discount > 0 && <div className={s.row}>
                        <span>Discount</span><span>−{money(bill.discount)}</span>
                    </div>}
                    {bill.tax != null && adjustments.taxMode !== "Off" && <div className={s.row}>
                        <span>Tax ({adjustments.rate}% {adjustments.taxMode.toLowerCase()})</span><span>{money(bill.tax)}</span>
                    </div>}
                    {delivery && cart.length > 0 &&
                        <div className={s.row}><span>Delivery charge</span><span>{fee === null ? "—" : money(fee)}</span></div>}
                    {cart.length > 0 && <div className={s.row} aria-live="polite">
                        <strong>Total</strong><b>{amount === null ? "—" : money(amount)}</b>
                    </div>}
                    `;
function main() {
    if (process.argv.slice(2).some(a => a !== "--check")) throw Error("Only --check is supported.");
    const original = fs.readFileSync(file, "utf8");
    let source = original.replaceAll("\r\n", "\n");
    if (source.includes("function draftTotals(") && source.includes("Reset discount and tax")) return console.log("Already installed.");
    function change(rx, replacement) {
        if ([...source.matchAll(rx)].length !== 1) throw Error("Unexpected billing code near " + rx + ". No changes made.");
        source = source.replace(rx, replacement);
    }
    change(/function Billing\s*\(/g, m => helpers + m);
    change(/const amount\s*=\s*fee\s*===\s*null\s*\|\|\s*!Number\.isSafeInteger\(subtotal\s*\+\s*fee\)\s*\?\s*null\s*:\s*subtotal\s*\+\s*\(cart.length\s*\?\s*fee\s*:\s*0\);/g, () => state);
    change(/aria-invalid=\{amount === null\}/g, () => "aria-invalid={fee === null}");
    change(/amount === null &&\s*\(?\s*<span role="alert">/g, m => m.replace("amount", "fee"));
    change(/"Check charge"/g, () => '"Check total"');
    change(/<div className=\{s.summary\}>[\s\S]*?(?=<p>Draft only\.)/g, m => {
        if (!m.includes("Delivery charge") || m.length > 1000 || !m.includes("money(subtotal)")) throw Error("Custom summary detected. No changes made.");
        return panel;
    });
    change(/function change\(key: string, delta: number\)\s*\{/g, m => m + '\n        if (cart.length === 1 && cart.some(row => row.key === key && row.quantity + delta <= 0)) {\n            setAdjustments(noAdjustments);\n        }');
    if (process.argv.includes("--check")) return console.log("Compatible. No files changed.");
    if (original.includes("\r\n")) source = source.replaceAll("\n", "\r\n");
    const backup = file + "." + Date.now() + ".bak";
    fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
    if (fs.readFileSync(file, "utf8") !== original) throw Error("File changed during install. Retry.");
    try { fs.writeFileSync(file, source) } catch (e) { fs.writeFileSync(file, original); throw e }
    console.log("Installed. Original saved at " + backup);
}
try { main() } catch (e) { console.error(e.message); process.exitCode = 1 }
