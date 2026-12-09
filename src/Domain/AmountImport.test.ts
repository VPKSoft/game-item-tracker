import { describe, expect, it } from "vitest";
import type { Save } from "../Schemas/SaveSchema.ts";
import type { Template } from "../Schemas/TemplateSchema.ts";
import {
    type AmountImportFile,
    defaultNameField,
    getImportTargets,
    importAmounts,
    parseAmountImport,
    suggestMapping,
    toCamelCase,
} from "./AmountImport.ts";
import { getCounterValue, getSaveItem } from "./Counters.ts";
import { createSave, createTemplate } from "./CreateSave.ts";
import { fishTemplate } from "./TestFixtures.ts";

const parse = (value: unknown): AmountImportFile => {
    const parsed = parseAmountImport(JSON.stringify(value));
    if (parsed.kind !== "file") {
        throw new Error(parsed.message);
    }
    return parsed.file;
};

const value = (t: Template, save: Save, itemId: string, variant: string, key: string) =>
    getCounterValue(
        t,
        getSaveItem(save, itemId),
        variant,
        key,
        t.items.find(i => i.id === itemId)
    );

/** A template without variants: Amount (max 10), a read-only Price, Acquired and To craft (requires Acquired). */
const plainTemplate = (): Template => ({
    ...createTemplate("Plain", "Game"),
    counterDefs: [
        { key: "amount", label: "Amount", kind: "manual", max: 10, order: 0 },
        { key: "price", label: "Price", kind: "manual", readOnly: true, order: 1 },
        { key: "acquired", label: "Acquired", kind: "manual", max: 1, order: 2 },
        { key: "craft", label: "To craft", kind: "manual", requires: "acquired", order: 3 },
    ],
    categories: [{ id: "all", name: "All", order: 0 }],
    items: [
        { id: "apple", categoryId: "all", name: "Apple", description: "", attributes: {}, tags: [] },
        { id: "pear", categoryId: "all", name: "Pear", description: "", attributes: {}, tags: [] },
    ],
});

describe("reading an amount import file", () => {
    it("finds the text and number fields in file order", () => {
        const file = parse([
            { name: "Bass", amount: 1 },
            { name: "Koi", starred: 2, note: "x", flag: true },
            "not an object",
        ]);
        expect(file.rows).toHaveLength(2);
        expect(file.textFields).toEqual(["name", "note"]);
        expect(file.numberFields).toEqual(["amount", "starred"]);
        expect(defaultNameField(file)).toBe("name");
    });

    it("uses the first text field when there is no name field", () => {
        expect(defaultNameField(parse([{ id: 1, title: "Bass", amount: 1 }]))).toBe("title");
        expect(defaultNameField(parse([{ title: "Bass", Name: "Bass", amount: 1 }]))).toBe("Name");
    });

    it("reports invalid files", () => {
        expect(parseAmountImport("{")).toMatchObject({ kind: "error", code: "amountImportInvalidJson" });
        expect(parseAmountImport('{"name":"Bass"}')).toMatchObject({ code: "amountImportNotArray" });
        expect(parseAmountImport("[1, 2]")).toMatchObject({ code: "amountImportNoRows" });
        expect(parseAmountImport('[{"amount": 1}]')).toMatchObject({ code: "amountImportNoTextField" });
        expect(parseAmountImport('[{"name": "Bass", "amount": "1"}]')).toMatchObject({
            code: "amountImportNoNumberField",
        });
    });
});

describe("field names in CamelCase", () => {
    it.each([
        ["amount", "Amount"],
        ["starred_amount", "StarredAmount"],
        ["inventoryCount", "InventoryCount"],
        ["in storage", "InStorage"],
        ["gold-2", "Gold2"],
        ["määrä", "Määrä"],
        ["__", "__"],
    ])("%s → %s", (field, expected) => {
        expect(toCamelCase(field)).toBe(expected);
    });
});

describe("import targets and suggestions", () => {
    it("lists editable counters per variant", () => {
        expect(getImportTargets(fishTemplate()).map(t => t.key)).toEqual([
            "inventory@normal",
            "inventory@starred",
            "placed@starred",
            "target@normal",
            "target@starred",
            "tradeable@normal",
            "tradeable@starred",
        ]);
        expect(getImportTargets(plainTemplate()).map(t => t.key)).toEqual(["amount@_", "acquired@_", "craft@_"]);
    });

    it("suggests counters by key, label and variant", () => {
        expect(
            suggestMapping(fishTemplate(), ["inventory", "starred_inventory", "Placed", "tradeable", "other"])
        ).toEqual({
            inventory: ["inventory@normal"],
            starred_inventory: ["inventory@starred"],
            Placed: ["placed@starred"],
            tradeable: ["tradeable@normal"],
            other: [],
        });
        expect(suggestMapping(plainTemplate(), ["amount", "Amount", "To craft", "price"])).toEqual({
            amount: ["amount@_"],
            Amount: [],
            "To craft": ["craft@_"],
            price: [],
        });
    });
});

describe("importing amounts", () => {
    it("sets mapped counters of items matched by name and skips unknown names", () => {
        const t = fishTemplate();
        const save = createSave(t, "S");
        const file = parse([
            { name: "bass", amount: 3, stars: 1 },
            { name: "  Ancient   KOI ", amount: 2 },
            { name: "Shark", amount: 9 },
            { name: "Shark", amount: 9 },
            { title: "no name", amount: 1 },
        ]);
        const result = importAmounts(t, save, file, "name", {
            amount: ["inventory@normal"],
            stars: ["inventory@starred", "placed@starred"],
        });
        expect(value(t, result.save, "bass", "normal", "inventory")).toBe(3);
        expect(value(t, result.save, "bass", "starred", "inventory")).toBe(1);
        expect(value(t, result.save, "bass", "starred", "placed")).toBe(1);
        expect(value(t, result.save, "koi", "normal", "inventory")).toBe(2);
        expect(result).toMatchObject({
            matchedRows: 2,
            unmatchedNames: ["Shark"],
            rowsWithoutName: 1,
            changedItems: 2,
            setValues: 4,
            cappedValues: 0,
            ignoredValues: 0,
        });
        expect(save.items.bass.counts.normal?.inventory ?? 0).toBe(0);
    });

    it("caps values at the maximum and at zero and rounds them", () => {
        const t = plainTemplate();
        const result = importAmounts(
            t,
            createSave(t, "S"),
            parse([
                { name: "Apple", amount: 25 },
                { name: "Pear", amount: -3 },
            ]),
            "name",
            { amount: ["amount@_"] }
        );
        expect(value(t, result.save, "apple", "_", "amount")).toBe(10);
        expect(value(t, result.save, "pear", "_", "amount")).toBe(0);
        expect(result.cappedValues).toBe(2);
        const rounded = importAmounts(t, createSave(t, "S"), parse([{ name: "Apple", amount: 2.6 }]), "name", {
            amount: ["amount@_"],
        });
        expect(value(t, rounded.save, "apple", "_", "amount")).toBe(3);
        expect(rounded.cappedValues).toBe(0);
    });

    it("leaves read-only counters, variants an item lacks and unique variants unchanged", () => {
        const t = fishTemplate();
        t.counterDefs.push({ key: "fixed", label: "Fixed", kind: "manual", readOnly: true, order: 5 });
        t.items = t.items.map(i => (i.id === "koi" ? { ...i, unique: ["starred"] } : i));
        const result = importAmounts(
            t,
            createSave(t, "S"),
            parse([
                { name: "Albino Eel", stars: 4 },
                { name: "Ancient Koi", stars: 4 },
            ]),
            "name",
            // A read-only target is not offered, but a mapping naming one is ignored.
            { stars: ["inventory@starred", "fixed@_"] }
        );
        expect(result.setValues).toBe(0);
        expect(result.ignoredValues).toBe(2);
        expect(result.changedItems).toBe(0);
    });

    it("sets a required counter before the counter that requires it", () => {
        const t = plainTemplate();
        const result = importAmounts(
            t,
            createSave(t, "S"),
            parse([
                { name: "Apple", craft: 5, acquired: 1 },
                { name: "Pear", craft: 5, acquired: 0 },
            ]),
            "name",
            { craft: ["craft@_"], acquired: ["acquired@_"] }
        );
        expect(value(t, result.save, "apple", "_", "craft")).toBe(5);
        expect(value(t, result.save, "pear", "_", "craft")).toBe(0);
        expect(result.ignoredValues).toBe(1);
    });

    it("skips counters a counter profile hides, turns off or fixes", () => {
        const t = plainTemplate();
        t.counterProfiles = [
            { key: "hidden", label: "Hidden", overrides: { amount: { use: "hidden" } } },
            { key: "fixed", label: "Fixed", overrides: { amount: { value: 2 } } },
        ];
        t.items = [
            { ...t.items[0], counterProfile: "hidden" },
            { ...t.items[1], counterProfile: "fixed" },
        ];
        const result = importAmounts(
            t,
            createSave(t, "S"),
            parse([
                { name: "Apple", amount: 5 },
                { name: "Pear", amount: 5 },
            ]),
            "name",
            { amount: ["amount@_"] }
        );
        expect(result.ignoredValues).toBe(2);
        expect(result.save.items.apple.counts._?.amount).toBeUndefined();
    });

    it("sets every item with the name, lets a later row win and skips non-number values", () => {
        const t = plainTemplate();
        t.items.push({ id: "apple-2", categoryId: "all", name: "Apple", description: "", attributes: {}, tags: [] });
        const result = importAmounts(
            t,
            createSave(t, "S"),
            parse([
                { name: "Apple", amount: 1 },
                { name: "Apple", amount: 4 },
                { name: "Pear", amount: "7" },
            ]),
            "name",
            { amount: ["amount@_"] }
        );
        expect(value(t, result.save, "apple", "_", "amount")).toBe(4);
        expect(value(t, result.save, "apple-2", "_", "amount")).toBe(4);
        expect(value(t, result.save, "pear", "_", "amount")).toBe(0);
        expect(result.changedItems).toBe(2);
    });

    it("returns the same save when nothing is mapped", () => {
        const t = plainTemplate();
        const save = createSave(t, "S");
        const result = importAmounts(t, save, parse([{ name: "Apple", amount: 1 }]), "name", { amount: [] });
        expect(result.save).toBe(save);
        expect(result.matchedRows).toBe(1);
    });

    it("matches aliases when no item has the name, ignoring case and extra spaces", () => {
        const t = plainTemplate();
        t.items[0].aliases = ["Red Apple", "Pear"];
        t.items[1].aliases = ["Green Pear", "green  pear"];
        const result = importAmounts(
            t,
            createSave(t, "S"),
            parse([
                { name: "  red APPLE ", amount: 2 },
                { name: "Pear", amount: 5 },
                { name: "Green Pear", amount: 3 },
                { name: "Yellow Pear", amount: 1 },
            ]),
            "name",
            { amount: ["amount@_"] }
        );
        expect(value(t, result.save, "apple", "_", "amount")).toBe(2);
        expect(value(t, result.save, "pear", "_", "amount")).toBe(3);
        expect(result).toMatchObject({
            matchedRows: 3,
            unmatchedNames: ["Yellow Pear"],
            changedItems: 2,
            setValues: 3,
        });
    });

    it("matches by another text field", () => {
        const t = plainTemplate();
        const result = importAmounts(t, createSave(t, "S"), parse([{ item: "Pear", amount: 6 }]), "item", {
            amount: ["amount@_"],
        });
        expect(value(t, result.save, "pear", "_", "amount")).toBe(6);
    });
});
