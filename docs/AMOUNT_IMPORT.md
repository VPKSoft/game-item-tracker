# Importing item amounts from a file

The Inventory view can set counters of a save from a JSON file that lists items by name with amounts, for example
a list exported from another tracker, a spreadsheet or a script. This document describes what the import does and the
structure of the file.

- User instructions: [USER_MANUAL.md, section 5.9](USER_MANUAL.md#59-importing-amounts-from-a-file).
- Implementation: [TECHNICAL_MANUAL.md, section 5.12](TECHNICAL_MANUAL.md#512-importing-amounts-amountimportts).

## 1. Requirements

| # | Requirement | How it is met |
|---|---|---|
| R1 | Amounts can be imported into an open save from a file that contains a JSON array of objects. | **Import amounts** in the Inventory toolbar opens a file picker and, for a valid file, the *Import amounts* dialog. |
| R2 | Each object names one item. Objects whose name matches no item are skipped automatically. | Names are compared with the item names of the save's template, ignoring case and extra spaces. The dialog lists the names that match nothing; they are not imported and are not an error. |
| R3 | A name field is the only required field. | Each object needs a text value in the name field. Objects without one are skipped and counted in the dialog. |
| R4 | The name field can be chosen. | The dialog offers every field that has a text value in the file. `name` is preselected when the file has it (any case), otherwise the first text field. |
| R5 | The file can have 1 to N number fields. | Every field that has a number value in at least one object is offered for import. |
| R6 | The user chooses which counters each number field sets, in a tag box. | Each number field has a multi-select box with the counters the user can edit. A field can set several counters (for example one amount into both *Inventory* and *Target*); a counter can be set by only one field. A field without counters is not imported. |
| R7 | Number fields are shown in CamelCase. | `amount` → **Amount**, `starred_amount` → **StarredAmount**, `inventoryCount` → **InventoryCount**. The original field name is shown as a tooltip. |
| R8 | The template's constraints apply. | Values are set with the same rules as the counter steppers on the item cards (see section 3). |
| R9 | Read-only counters have no effect. | Read-only counters are not offered, and counters that are read-only for an item through its counter profile are left unchanged. |
| R10 | An amount above the maximum is set to the maximum. | The maximum is the item's own one: its counter profile's maximum, else the value of the counter's *maximum from* counter, else the counter's maximum. Negative amounts become 0 and decimals are rounded. |
| R11 | The user sees what will happen before anything changes. | The dialog previews the number of matched objects and changed items, values that are capped, values that are not set and the names that match no item. Nothing changes until **Import** is clicked. |

## 2. File structure

The file is UTF-8 JSON. Any file name works; `.json` is offered by the file picker.

```json
[
    {
        "name": "Bass",
        "amount": 3,
        "starred": 1
    },
    {
        "name": "Ancient Koi",
        "amount": 2
    },
    {
        "name": "Albino Eel",
        "amount": 1,
        "starred": 0,
        "note": "Text fields other than the name field are ignored"
    }
]
```

| Part | Rule |
|---|---|
| Top level | A JSON array. Entries that are not objects (numbers, strings, nested arrays, `null`) are ignored. At least one object is required. |
| Name field | A text (string) field, by default `name`. Its value is matched to item names, ignoring upper and lower case, leading and trailing spaces and repeated spaces. The file must have at least one text field. |
| Number fields | Fields with JSON number values (`3`, `2.5`, `-1`). The file must have at least one. Field names are free; they need not match counter names. |
| Other values | Booleans, `null`, objects, arrays and numbers written as text (`"3"`) are not imported. A number field missing from an object leaves that object's counters unchanged. |
| Field order | Fields are listed in the order they first appear in the file. Objects may have different fields. |

Errors that stop the import (shown as a message, nothing changes):

| Problem | Message |
|---|---|
| Not valid JSON | *The file is not valid JSON.* |
| Not an array | *The file must contain a JSON array of objects.* |
| No objects in the array | *The array contains no objects.* |
| No text field | *The objects have no text field to match the item names with.* |
| No number field | *The objects have no number fields to import.* |

## 3. Import rules

1. **Matching.** Each object is matched to every item of the template with the same name. When a template has two
   items with one name (for example the same item in two bundles), both get the values. When several objects have the
   same name, the later object wins.
2. **Counters offered.** The editable manual counters of the template. In a template with variants each counter is
   offered once per variant it applies to, labeled *Counter (Variant)*, for example *Inventory (Starred)*. Computed
   counters (such as *Total*) and read-only counters are not offered.
3. **Suggestions.** When the dialog opens, a number field whose name is a counter's key or label is set to that
   counter (`inventory` → *Inventory*; in a template with variants, the counter's first variant). A field named after a
   counter and a variant together is set to that variant (`starred_inventory`, `inventoryStarred` → *Inventory
   (Starred)*). Names are compared without case, spaces and punctuation. The suggestions can be changed freely.
4. **Values.** Numbers are rounded to whole numbers and kept between 0 and the item's maximum (R10). The dialog counts
   the values that were changed this way.
5. **Values that are not set.** A value is left unchanged, and counted in the dialog, when for that item the counter
   - is hidden, turned off or fixed by the item's counter profile, or read-only;
   - does not apply to the variant, or the item does not have the variant;
   - belongs to a unique variant (unique variants are marked obtained, not counted);
   - requires another counter that is 0 (for example *To craft* requires *Acquired*).
   These are the same counters the item cards do not let the user change.
6. **Order.** Counters without a requirement are set first, so one object can set both *Acquired* and *To craft*.
7. **Other data.** Only counter values change. Notes, tags, obtained marks, hidden marks and the materials list are
   not touched. Counters that no field sets keep their values.
8. **Saving.** The import is one change to the save, saved automatically like a counter edit. It cannot be undone
   automatically; export the save first to keep a copy.

## 4. Example

Template: fish with the variants *Normal* and *Starred* and the counters *Inventory*, *Placed* (starred only) and
*Tradeable* (maximum 99). File:

```json
[
    { "name": "bass", "inventory": 3, "starred_inventory": 1, "tradeable": 150 },
    { "name": "Shark", "inventory": 2 }
]
```

The dialog shows the number fields **Inventory**, **StarredInventory** and **Tradeable**, suggested as *Inventory
(Normal)*, *Inventory (Starred)* and *Tradeable (Normal)*. Importing sets Bass's normal inventory to 3, its starred
inventory to 1 and its normal tradeable amount to 99 (capped), and lists *Shark* as a name that matches no item.
