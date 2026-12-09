import type { Save, SaveItem } from "../Schemas/SaveSchema.ts";
import type { CounterDef, Template, TemplateItem } from "../Schemas/TemplateSchema.ts";
import { createMessage, type LocalizedMessage } from "../Types/LocalizedMessage.ts";
import { getBulkCounters, getBulkVariants } from "./BulkEdits.ts";
import {
    clampCounter,
    counterAppliesTo,
    getCounterMax,
    getItemVariants,
    getSaveItem,
    isCounterVisible,
    isEditableForItem,
    isRequirementUnmet,
    isVariantUnique,
    noVariantKey,
    setCounterValue,
} from "./Counters.ts";

/** English templates of the amount import file messages, by code (translated under `messages.<code>`). */
const amountImportMessages = {
    amountImportInvalidJson: "The file is not valid JSON.",
    amountImportNotArray: "The file must contain a JSON array of objects.",
    amountImportNoRows: "The array contains no objects.",
    amountImportNoTextField: "The objects have no text field to match the item names with.",
    amountImportNoNumberField: "The objects have no number fields to import.",
} as const;

/** The code of an amount import file message. */
type AmountImportMessageCode = keyof typeof amountImportMessages;

/** One object of an amount import file. */
type AmountImportRow = Record<string, unknown>;

/** A parsed amount import file. */
type AmountImportFile = {
    /** The objects of the array; other array entries are left out. */
    rows: AmountImportRow[];
    /** Fields with a text value in at least one object, in the order they first appear. */
    textFields: string[];
    /** Fields with a number value in at least one object, in the order they first appear. */
    numberFields: string[];
};

/** The result of reading an amount import file. */
type ParsedAmountImport =
    | { kind: "file"; file: AmountImportFile }
    | ({ kind: "error" } & LocalizedMessage<AmountImportMessageCode>);

/** A counter of one variant that a number field can be imported into. */
type ImportTarget = {
    /** `counterKey@variantKey`; the variant key is `_` for templates without variants. */
    key: string;
    counter: CounterDef;
    variantKey: string;
    /** The variant label, undefined for templates without variants. */
    variantLabel?: string;
};

/** The import targets chosen for each number field: field name → target keys. */
type AmountImportMapping = Record<string, string[]>;

/** What an import does (or did). */
type AmountImportResult = {
    /** The updated save; the same object when nothing was set. */
    save: Save;
    /** The rows whose name matched at least one item. */
    matchedRows: number;
    /** The distinct names that matched no item, in file order. */
    unmatchedNames: string[];
    /** The rows without a text value in the name field. */
    rowsWithoutName: number;
    /** The items that got at least one value. */
    changedItems: number;
    /** The counter values set. */
    setValues: number;
    /** The values set lower (to the item's maximum) or raised (to 0). */
    cappedValues: number;
    /** The values not set: the counter is read-only, hidden, off, fixed, locked or unique for the item, or does not
     * apply to the item's variant. */
    ignoredValues: number;
};

const error = (code: AmountImportMessageCode): ParsedAmountImport => ({
    kind: "error",
    ...createMessage(amountImportMessages, code),
});

/** The preferred name field: `name` (any case) when the file has it, else the first text field. */
const defaultNameField = (file: AmountImportFile): string | undefined =>
    file.textFields.find(f => f === "name") ??
    file.textFields.find(f => f.toLowerCase() === "name") ??
    file.textFields[0];

/** Reads an amount import file: a JSON array of objects with a text field for the item name and number fields. */
const parseAmountImport = (text: string): ParsedAmountImport => {
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        return error("amountImportInvalidJson");
    }
    if (!Array.isArray(json)) {
        return error("amountImportNotArray");
    }
    const rows = json.filter((r): r is AmountImportRow => typeof r === "object" && r !== null && !Array.isArray(r));
    if (rows.length === 0) {
        return error("amountImportNoRows");
    }
    const textFields = new Set<string>();
    const numberFields = new Set<string>();
    for (const row of rows) {
        for (const [field, value] of Object.entries(row)) {
            if (typeof value === "string") {
                textFields.add(field);
            } else if (typeof value === "number" && Number.isFinite(value)) {
                numberFields.add(field);
            }
        }
    }
    if (textFields.size === 0) {
        return error("amountImportNoTextField");
    }
    if (numberFields.size === 0) {
        return error("amountImportNoNumberField");
    }
    return { kind: "file", file: { rows, textFields: [...textFields], numberFields: [...numberFields] } };
};

/**
 * Shows a field name in CamelCase (upper camel case): words split at separators (`_`, `-`, spaces, …) and at
 * lower-to-upper case changes, each starting with a capital letter. `amount` → `Amount`, `starred_amount` →
 * `StarredAmount`, `inventoryCount` → `InventoryCount`.
 */
const toCamelCase = (field: string): string => {
    const words = field
        .split(/[^\p{L}\p{N}]+/u)
        .flatMap(w => w.split(/(?<=\p{Ll})(?=\p{Lu})/u))
        .filter(w => w.length > 0);
    return words.length > 0 ? words.map(w => w[0].toLocaleUpperCase() + w.slice(1)).join("") : field;
};

/** The counters (per variant) that number fields can be imported into: the editable manual counters, in order. */
const getImportTargets = (template: Template): ImportTarget[] =>
    getBulkCounters(template).flatMap(counter =>
        template.variantDefs.length === 0
            ? [{ key: `${counter.key}@${noVariantKey}`, counter, variantKey: noVariantKey }]
            : getBulkVariants(template, counter).map(v => ({
                  key: `${counter.key}@${v.key}`,
                  counter,
                  variantKey: v.key,
                  variantLabel: v.label,
              }))
    );

/** Lower case letters and digits only, for comparing field names with counter and variant names. */
const simplify = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Suggests a target for each number field whose name is a counter's key or label (`amount` → Amount), or a counter
 * and a variant together (`starredAmount`, `amount_starred` → Amount of the Starred variant). A plain counter name goes
 * to the counter's first variant. Each target is suggested once at most.
 */
const suggestMapping = (template: Template, fields: string[]): AmountImportMapping => {
    const targets = getImportTargets(template);
    const used = new Set<string>();
    const mapping: AmountImportMapping = {};
    for (const field of fields) {
        const name = simplify(field);
        const target = targets.find(target => {
            if (used.has(target.key)) {
                return false;
            }
            const counterNames = [target.counter.key, target.counter.label].map(simplify);
            if (target.variantLabel === undefined) {
                return counterNames.includes(name);
            }
            const variantNames = [target.variantKey, target.variantLabel].map(simplify);
            const first = targets.find(t => t.counter === target.counter) === target;
            return (
                (first && counterNames.includes(name)) ||
                counterNames.some(c => variantNames.some(v => name === c + v || name === v + c))
            );
        });
        mapping[field] = target ? [target.key] : [];
        if (target) {
            used.add(target.key);
        }
    }
    return mapping;
};

/** An item name made comparable: trimmed, single spaces, lower case. */
const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** Whether the import may set the counter of this variant of the item: what the item's cards let the user change. */
const canImport = (template: Template, def: CounterDef, item: TemplateItem, saveItem: SaveItem, variantKey: string) =>
    isEditableForItem(template, def, item) &&
    isCounterVisible(template, def, item) &&
    counterAppliesTo(def, variantKey) &&
    getItemVariants(template, item).some(v => v.key === variantKey) &&
    !isVariantUnique(item, variantKey) &&
    !isRequirementUnmet(template, def, saveItem, variantKey, item);

/**
 * Imports amounts into a save. Each row is matched to the items with the same name (ignoring case and extra spaces),
 * or when no item has that name, to the items with it as an alias; rows without a match are skipped. Each mapped number field sets its target counters with the same rules as the
 * item cards: values are rounded and kept within 0 and the item's maximum, and read-only, hidden, turned off, fixed,
 * locked and unique counters are left unchanged. Counters without a requirement are set first, so a row can set a
 * counter and one that requires it. A later row with the same name wins.
 */
const importAmounts = (
    template: Template,
    save: Save,
    file: AmountImportFile,
    nameField: string,
    mapping: AmountImportMapping
): AmountImportResult => {
    const targetsByKey = new Map(getImportTargets(template).map(t => [t.key, t]));
    const fields = Object.entries(mapping)
        .flatMap(([field, keys]) =>
            keys.flatMap(key => {
                const target = targetsByKey.get(key);
                return target ? [{ field, target }] : [];
            })
        )
        .sort(
            (a, b) =>
                Number(a.target.counter.requires !== undefined) - Number(b.target.counter.requires !== undefined) ||
                a.target.counter.order - b.target.counter.order
        );
    const itemsByName = new Map<string, TemplateItem[]>();
    const itemsByAlias = new Map<string, TemplateItem[]>();
    for (const item of template.items) {
        const name = normalizeName(item.name);
        itemsByName.set(name, [...(itemsByName.get(name) ?? []), item]);
        for (const alias of new Set((item.aliases ?? []).map(normalizeName))) {
            if (alias !== name) {
                itemsByAlias.set(alias, [...(itemsByAlias.get(alias) ?? []), item]);
            }
        }
    }

    const result: Omit<AmountImportResult, "save" | "changedItems"> = {
        matchedRows: 0,
        unmatchedNames: [],
        rowsWithoutName: 0,
        setValues: 0,
        cappedValues: 0,
        ignoredValues: 0,
    };
    const unmatched = new Set<string>();
    let items: Save["items"] | undefined;
    const changed = new Set<string>();
    for (const row of file.rows) {
        const name = row[nameField];
        if (typeof name !== "string" || name.trim() === "") {
            result.rowsWithoutName++;
            continue;
        }
        const matches = itemsByName.get(normalizeName(name)) ?? itemsByAlias.get(normalizeName(name));
        if (!matches) {
            unmatched.add(name.trim());
            continue;
        }
        result.matchedRows++;
        for (const item of matches) {
            let saveItem = items?.[item.id] ?? getSaveItem(save, item.id);
            let set = false;
            for (const { field, target } of fields) {
                const value = row[field];
                if (typeof value !== "number" || !Number.isFinite(value)) {
                    continue;
                }
                if (!canImport(template, target.counter, item, saveItem, target.variantKey)) {
                    result.ignoredValues++;
                    continue;
                }
                const max = getCounterMax(template, target.counter, item);
                if (clampCounter(target.counter, value, max) !== Math.round(value)) {
                    result.cappedValues++;
                }
                saveItem = setCounterValue(template, saveItem, target.variantKey, target.counter.key, value, item);
                result.setValues++;
                set = true;
            }
            if (set) {
                items ??= { ...save.items };
                items[item.id] = saveItem;
                changed.add(item.id);
            }
        }
    }
    result.unmatchedNames = [...unmatched];
    return {
        ...result,
        save: items ? { ...save, updatedAt: new Date().toISOString(), items } : save,
        changedItems: changed.size,
    };
};

export type {
    AmountImportFile,
    AmountImportMapping,
    AmountImportMessageCode,
    AmountImportResult,
    AmountImportRow,
    ImportTarget,
    ParsedAmountImport,
};
export {
    amountImportMessages,
    defaultNameField,
    getImportTargets,
    importAmounts,
    parseAmountImport,
    suggestMapping,
    toCamelCase,
};
