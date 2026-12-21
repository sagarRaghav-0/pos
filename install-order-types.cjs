const fs = require("node:fs");
const root = "frontend/components/pos/PosContent";
const ts = root + ".tsx", css = root + ".module.css";
const changes = [];
function prepare(file, pairs) {
    const original = fs.readFileSync(file, "utf8");
    let src = original.replaceAll("\r\n", "\n");
    for (const [from, to] of pairs) {
        if (src.includes(to)) continue;
        if (src.split(from).length !== 2) throw Error("Unexpected source in " + file + " near " + from + ". No changes made.");
        src = src.replace(from, () => to);
    }
    if (original.includes("\r\n")) src = src.replaceAll("\n", "\r\n");
    if (src !== original) changes.push({ file, original, src });
}
const helpers = `const modes = ["Dine-in", "Takeaway", "Home delivery"] as const;
type OrderMode = typeof modes[number];
const blankDetails = { table: "", name: "", phone: "", address: "", fee: "" };

function deliveryPaise(input: string): number | null {
    const value = input.trim();
    if (!value) return 0;
    if (!/^[0-9]+(?:\\.[0-9]{1,2})?$/.test(value)) return null;
    const [whole, fraction = ""] = value.split(".");
    const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isSafeInteger(amount) ? amount : null;
}

`;
const state = `    const [mode, setMode] = useState<OrderMode>("Dine-in");
    const [details, setDetails] = useState(blankDetails);
    const delivery = mode === "Home delivery";
    const subtotal = total(cart);
    const fee = delivery ? deliveryPaise(details.fee) : 0;
    const amount = fee === null || !Number.isSafeInteger(subtotal + fee) ? null
        : subtotal + (cart.length ? fee : 0);
    function updateDetail(key: keyof typeof blankDetails, value: string) {
        setDetails(previous => ({ ...previous, [key]: value }));
    }
`;
const panel = `                <div className={s.fulfilment}>
                    <div className={s.modeChoice} role="group" aria-label="Order type">
                        {modes.map(value => <button key={value} type="button" aria-pressed={mode === value}
                            onClick={() => setMode(value)}>{value}</button>)}
                    </div>
                    {mode === "Dine-in" ? <label>Table number
                        <input autoComplete="off" maxLength={24} placeholder="e.g. 12 or A4" required
                            value={details.table} onChange={e => updateDetail("table", e.target.value)} />
                    </label> : <>
                        <label>Customer name{!delivery && " (optional)"}
                            <input autoComplete="off" maxLength={100} required={delivery} value={details.name}
                                onChange={e => updateDetail("name", e.target.value)} />
                        </label>
                        <label>Phone{!delivery && " (optional)"}
                            <input type="tel" autoComplete="off" maxLength={24} required={delivery} value={details.phone}
                                onChange={e => updateDetail("phone", e.target.value)} />
                        </label>
                        {delivery && <>
                            <label>Delivery address
                                <textarea autoComplete="off" rows={2} maxLength={400} required value={details.address}
                                    onChange={e => updateDetail("address", e.target.value)} />
                            </label>
                            <label>Delivery charge (₹)
                                <input inputMode="decimal" autoComplete="off" placeholder="0" value={details.fee}
                                    aria-invalid={amount === null} onChange={e => updateDetail("fee", e.target.value)} />
                            </label>
                            {amount === null && <span role="alert">Enter a valid non-negative charge with up to two decimal places.</span>}
                        </>}
                    </>}
                    {Object.values(details).some(Boolean) && <button type="button" className={s.clearDetails}
                        onClick={() => setDetails(blankDetails)}>Clear details for all types</button>}
                </div>
`;
const summary = `<div className={s.summary}>
                    <div className={s.row}><strong>Subtotal</strong><b>{money(subtotal)}</b></div>
                    {delivery && cart.length > 0 && <>
                        <div className={s.row}><span>Delivery charge</span><span>{fee === null ? "—" : money(fee)}</span></div>
                        <div className={s.row} aria-live="polite"><strong>Total</strong><b>{amount === null ? "—" : money(amount)}</b></div>
                    </>}`;
const styles = `
.fulfilment {display:grid;gap:10px;margin:16px 0;min-width:0}
.modeChoice {display:flex;flex-wrap:wrap;gap:4px;background:#fff8ee;border-radius:12px;padding:4px;border:1px solid var(--line)}
.modeChoice button {flex:1 1 68px;min-height:44px;line-height:1.2;padding:6px 3px;font-size:13px;border-radius:9px}
.modeChoice button[aria-pressed=true] {background:var(--red);color:white}
.fulfilment label {display:grid;gap:4px;font-size:13px;font-weight:700;min-width:0}
.fulfilment input,.fulfilment textarea {min-width:0;width:100%;border:1px solid var(--line);border-radius:10px;min-height:44px;font-weight:500;padding:9px 11px;font-size:16px;background:white;resize:vertical}
.fulfilment textarea:focus-visible {outline:3px solid #bb6314;outline-offset:2px}
.fulfilment [role=alert],.clearDetails {font-size:13px;color:#ab2020}
.clearDetails {justify-self:start;padding:6px 0}
.summary .row + .row {margin-top:8px}
`;
function main() {
    if (process.argv.slice(2).some(a => a !== "--check")) throw Error("Supported flag is --check");
    const billing = "function Billing({ menu, outletName }:";
    const order = "    const order = useRef<HTMLElement>(null);";
    const empty = "                {!cart.length && <div className={s.empty}>";
    prepare(ts, [[billing, helpers + billing], [order, state + order], [empty, panel + empty],
    ['<div className={s.summary}><div className={s.row}><strong>Subtotal</strong><b>{money(total(cart))}</b></div>', summary],
    ['View order ({count}) · {money(total(cart))}', 'View order ({count}) · {amount === null ? "Check charge" : money(amount)}']]);
    const original = fs.readFileSync(css, "utf8");
    const classes = ["fulfilment", "modeChoice", "clearDetails"];
    const has = name => new RegExp("\\." + name + "\\b").test(original);
    if (!classes.every(has)) {
        if (classes.some(has) || !["root", "order", "summary"].every(has)) {
            throw Error("Unexpected or partial POS stylesheet. No files changed.");
        }
        const eol = original.includes("\r\n") ? "\r\n" : "\n";
        const src = original + eol + "/* POS order types */" + styles.replaceAll("\n", eol);
        changes.push({ file: css, original, src });
    }
    if (!changes.length) return console.log("Already installed.");
    if (process.argv.includes("--check")) return console.log("Compatible. No files changed.");
    const backup = ".pos-backup-" + Date.now();
    fs.mkdirSync(backup);
    for (const c of changes) fs.writeFileSync(backup + "/" + c.file.split("/").pop() + ".bak", c.original, { flag: "wx" });
    const written = [];
    try {
        for (const c of changes) {
            if (fs.readFileSync(c.file, "utf8") !== c.original) throw Error("Source changed. Please retry.");
            written.push(c);
            fs.writeFileSync(c.file, c.src);
        }
    } catch (e) { for (const c of written) fs.writeFileSync(c.file, c.original); throw e }
    console.log("Order types installed. Original files saved in " + backup);
}
try { main() } catch (e) { console.error(e.message); process.exitCode = 1 }
