import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildPosMenu, type PosRecords } from "../src/services/posMenu.service";

const id = (n: number) => n.toString(16).padStart(24, "0");
const scope = { businessId: id(1), outletId: id(2) };
const { businessId } = scope;
const flags = { isAvailable: true, isOutOfStock: false };
const category = { businessId, _id: id(3), name: "Pizza", isActive: true };
const variant = { _id: id(5), name: "Regular", pricePaise: 14900, isActive: true };
const product = {
    businessId, _id: id(4), categoryId: category._id, name: "Farmhouse", foodType: "VEG",
    isActive: true, addonGroupIds: [id(6)], variants: [variant, { ...variant, _id: id(10), isActive: false }],
};
const option = { _id: id(7), name: "Corn", pricePaise: 2500, isActive: true, foodType: "VEG" };
const group = {
    businessId, _id: id(6), name: "Extras", isActive: true, minSelections: 0, maxSelections: 2,
    options: [option, { ...option, _id: id(8), name: "Mushroom" }],
};
const local = {
    ...scope, ...flags, addonGroupId: group._id,
    optionOverrides: [
        { ...flags, optionId: id(7), pricePaise: 0 },
        { ...flags, optionId: id(8), isOutOfStock: true, pricePaise: null },
    ],
};
const prices = {
    ...scope, ...flags, productId: product._id,
    variantOverrides: [{ ...flags, variantId: variant._id, pricePaise: 18900 }],
};
function menu(changes: Partial<PosRecords> = {}, outletId = scope.outletId) {
    return buildPosMenu({ businessId, outletId }, {
        categories: [category], products: [product], groups: [group],
        productSettings: [prices], addonSettings: [local], ...changes,
    });
}
test("A portion limit follows the option across outlets even when free", () => {
    const groups = [{ ...group, options: group.options.map(o => ({ ...o, maxQuantity: 2 })) }];
    for (const branch of [scope.outletId, id(99)]) {
        const choice = menu({ groups }, branch).products[0]?.addonGroups[0]?.options[0];
        assert.equal(choice?.maxQuantity, 2);
        assert.equal(choice?.pricePaise, branch === scope.outletId ? 0 : option.pricePaise);
    }
});
test("Only sellable variants with local prices", () => {
    assert.deepEqual(menu().products[0]?.variants, [{ variantId: id(5), name: "Regular", pricePaise: 18900 }]);
});
test("Free options survive, stock and maximum reflect available options", () => {
    const extra = menu().products[0]?.addonGroups[0];
    assert.equal(extra?.maxSelections, 1);
    assert.deepEqual(extra?.options, [{ optionId: id(7), name: "Corn", foodType: "VEG", pricePaise: 0 }]);
});
test("A second branch inherits central prices and stock", () => {
    const row = menu({}, id(9)).products[0];
    assert.equal(row?.variants[0]?.pricePaise, 14900);
    assert.equal(row?.addonGroups[0]?.options.length, 2);
    assert.equal(row?.addonGroups[0]?.options[0]?.pricePaise, 2500);
});
test("Inactive category hides its products and empty categories", () => {
    const result = menu({ categories: [{ ...category, isActive: false }] });
    assert.deepEqual(result.products, []);
    assert.deepEqual(result.categories, []);
});
test("Product and variant stock are enforced", () => {
    assert.equal(menu({ productSettings: [{ ...prices, isOutOfStock: true }] }).products.length, 0);
    assert.equal(menu({
        productSettings: [{
            ...prices, variantOverrides: [
                { ...flags, variantId: id(5), isOutOfStock: true },
            ]
        }]
    }).products.length, 0);
});
test("Disabled optional group leaves product sellable", () => {
    assert.deepEqual(menu({ addonSettings: [{ ...local, isAvailable: false }] }).products[0]?.addonGroups, []);
});
test("Required group must be active and meet minimum", () => {
    assert.equal(menu({ groups: [{ ...group, minSelections: 2 }] }).products.length, 0);
    assert.equal(menu({ groups: [{ ...group, minSelections: 1, isActive: false }] }).products.length, 0);
    assert.equal(menu({ groups: [{ ...group, minSelections: 1 }] }).products.length, 1);
});
test("Foreign or missing references are excluded", () => {
    assert.equal(menu({ groups: [] }).products.length, 0);
    assert.equal(menu({ groups: [{ ...group, businessId: id(99) }] }).products.length, 0);
    assert.equal(menu({ products: [{ ...product, businessId: id(99) }] }).products.length, 0);
    assert.equal(menu({ addonSettings: [{ ...local, businessId: id(99) }] })
        .products[0]?.addonGroups[0]?.options[0]?.pricePaise, 2500);
});
