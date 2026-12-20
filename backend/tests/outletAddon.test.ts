// Run from backend with npx tsx --test tests/outletAddon.test.ts
// In-memory tests only. No database or Clerk credentials required.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { resolveOutletAddon } from "../src/services/outletAddon.service";

const options = ["Extra Cheese", "Paneer", "Sweet Corn", "Mushroom", "Jalapeño"]
    .map((name, i) => ({
        _id: String(i), name, pricePaise: [4500, 6000, 2500, 3500, 3000][i]!,
        foodType: "VEG", isActive: true,
    }));
const group = {
    _id: "group", name: "Extra Toppings", isActive: true,
    minSelections: 2, maxSelections: 3, options
};

function stock(count: number) {
    return {
        isAvailable: true, isOutOfStock: false,
        optionOverrides: options.slice(count).map(option => ({
            optionId: option._id, pricePaise: null, isAvailable: true, isOutOfStock: true,
        })),
    };
}

for (const count of [0, 1, 2, 3, 5]) {
    test("Minimum 2 with " + count + " available", () => {
        const result = resolveOutletAddon(group, stock(count));
        assert.equal(result.availableCount, count);
        assert.equal(result.blocksProduct, count < 2);
        assert.equal(result.canSelect, count >= 2);
        assert.equal(result.reason, count < 2 ? "MINIMUM_UNMET" : null);
        assert.equal(result.options.filter(o => o.canSelect).length, count < 2 ? 0 : count);
        for (const [index, option] of result.options.entries()) {
            assert.equal(option.reason, index >= count ? "OPTION_OUT_OF_STOCK" : result.reason);
        }
    });
}

test("Optional group can be skipped when empty", () => {
    const result = resolveOutletAddon({ ...group, minSelections: 0 }, stock(0));
    assert.equal(result.reason, "NO_AVAILABLE_OPTIONS");
    assert.equal(result.blocksProduct, false);
    assert.equal(result.canSelect, false);
});

for (const [reason, central, local] of [
    ["GROUP_INACTIVE", { isActive: false }, {}],
    ["GROUP_UNAVAILABLE", {}, { isAvailable: false }],
    ["GROUP_OUT_OF_STOCK", {}, { isOutOfStock: true }],
] as const) {
    test(reason + " blocks only required groups", () => {
        for (const minSelections of [0, 2]) {
            const result = resolveOutletAddon({ ...group, ...central, minSelections }, { ...stock(5), ...local });
            assert.equal(result.reason, reason);
            assert.equal(result.blocksProduct, minSelections > 0);
            assert.equal(result.availableCount, 0);
            assert.ok(result.options.every(o => !o.canSelect && o.reason === reason));
        }
    });
}

test("A free option counts, an inactive option does not", () => {
    const local = stock(2);
    const settings = {
        ...local, optionOverrides: [...local.optionOverrides,
        { optionId: "0", pricePaise: 0, isAvailable: true, isOutOfStock: false }]
    };
    const ok = resolveOutletAddon(group, settings);
    assert.equal(ok.options[0]?.pricePaise, 0);
    assert.equal(ok.blocksProduct, false);
    const limited = resolveOutletAddon({
        ...group, options: options.map((o, i) =>
        ({ ...o, isActive: i !== 1 }))
    }, settings);
    assert.equal(limited.availableCount, 1);
    assert.equal(limited.reason, "MINIMUM_UNMET");
    assert.equal(limited.options[1]?.reason, "OPTION_INACTIVE");
    assert.equal(limited.blocksProduct, true);
});

test("Delhi stock changes leave Hisar unchanged and restocking clears the block", () => {
    const hisar = resolveOutletAddon(group, stock(5));
    assert.equal(resolveOutletAddon(group, stock(1)).blocksProduct, true);
    assert.equal(resolveOutletAddon(group, stock(2)).blocksProduct, false);
    assert.deepEqual(resolveOutletAddon(group, stock(5)), hisar);
});
