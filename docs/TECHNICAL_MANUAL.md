# Game Item Tracker: Technical Manual

This manual is for programmers and AI coding agents working on the code. It describes how the app is built, where things live, what must stay true, and how to make common changes.

- End-user documentation: [USER_MANUAL.md](USER_MANUAL.md) (with screenshots).
- Original design and its reasoning: [PLAN.md](PLAN.md).
- Contribution rules: [AGENTS.md](../AGENTS.md).

## Quick facts

| Topic | Value |
|---|---|
| App type | Client-only PWA. No backend. The only network call is the optional online template catalog (section 7.1). |
| Hosting | GitHub Pages at `https://vpksoft.github.io/game-item-tracker/` |
| Stack | React 19, TypeScript, Vite, Ant Design 6, styled-components, vite-plugin-pwa |
| Localization | i18next + react-i18next (`src/Localization`): English (default) and Finnish |
| Data validation | Zod 4 (`src/Schemas`) |
| Storage | IndexedDB through `idb` (`src/Storage/Database.ts`); localStorage for UI preferences only |
| Search | Fuse.js (`src/Domain/Search.ts`) |
| Grid | `@tanstack/react-virtual` (`src/Components/VirtualGrid.tsx`) |
| Tests | Vitest + jsdom + Testing Library + fake-indexeddb |
| Lint/format | Biome (`biome.json`) |
| Node | 26.x (CI) |
| Default branch | `develop`. All changes go through pull requests. |
| Required checks | `npm run lint`, `npx tsc -b`, `npm test` |
| Versioning | Semantic Versioning in `package.json`; a version bump merged to `develop` creates a `vX.Y.Z` tag and GitHub release (section 12.1) |

## Contents

1. [Domain model](#1-domain-model)
2. [Repository layout](#2-repository-layout)
3. [Architecture](#3-architecture)
4. [Data formats](#4-data-formats)
5. [Domain logic](#5-domain-logic)
6. [Storage and persistence](#6-storage-and-persistence)
7. [Files: import and export](#7-files-import-and-export)
8. [Images](#8-images)
9. [UI](#9-ui)
10. [Sample templates (Palia)](#10-sample-templates-palia)
11. [Testing](#11-testing)
12. [Build, CI and conventions](#12-build-ci-and-conventions)
13. [Invariants](#13-invariants)
14. [How-to recipes](#14-how-to-recipes)
15. [Design history](#15-design-history)
16. [Known limitations](#16-known-limitations)

---

## 1. Domain model

The app has two document types. Keeping them apart is the central design decision.

| | Template | Save |
|---|---|---|
| Purpose | What exists in a game | What one user owns |
| Edited in | `src/Views/TemplateEditor.tsx` | `src/Views/InventoryEditor.tsx` |
| Identity | `templateId` (UUID) + `version` (semver) | `saveId` (UUID) |
| File extension | `.gitemplate.json` | `.gisave.json` |
| `format` field | `game-item-tracker/template` | `game-item-tracker/save` |
| Schema | `src/Schemas/TemplateSchema.ts` | `src/Schemas/SaveSchema.ts` |

A save references exactly one template version (`save.template.templateId` + `save.template.version`). It stores **only user data**: counter values, obtained marks, hidden marks, notes, tag differences and gathered material amounts. Names, descriptions, images, attributes and counter definitions are always looked up from the template by stable ids. This makes saves small and makes template upgrades possible without copying data.

Template building blocks:

| Concept | Type | Notes |
|---|---|---|
| Category | `Category` | Tree through optional `parentId`. Selecting a parent in the browser includes its children. |
| Item | `TemplateItem` | Stable `id` (slug). Never reuse an id for a different item. |
| Attribute | `AttributeDef` | Read-only numbers in saves (e.g. rarity 1–5), optional named `levels` with colors. |
| Counter | `CounterDef` | `manual` (user edits) or `computed` (sum of manual counters). Optional role `owned` / `target` / `planned`, optional `variants` limit, optional `max`. A `readOnly` manual counter takes its value from the item's `defaults` and is never stored in saves. A manual counter with `maxFrom` takes its maximum per item from a read-only counter. A manual counter with `requires` counts and can be changed only while another manual counter is above 0 (e.g. To craft requires Acquired). A computed counter with `acrossVariants` sums over all variants of the item and is shown once per item, below the variant rows (e.g. Total = Normal + Starred amount). |
| Counter profile | `CounterProfile` | Named set of per-counter overrides in `template.counterProfiles`: hide a counter, turn it off, fix its value or replace its maximum. Assigned to a category (`Category.counterProfile`, inherited by child categories) or an item (`TemplateItem.counterProfile`, wins). Section 5.1. |
| Variant | `VariantDef` | Splits an item's amounts into rows, e.g. `normal` and `starred` fish. |
| Material | `Material` | Something items are made from, in `template.materials`; `TemplateItem.materials` says how many of each one item needs. With a `planned` counter, saves get a materials list (section 5.9). |
| Unique | `TemplateItem.unique` | `true` (whole item) or a list of variant keys. A unique variant has an obtained flag instead of counters. |
| Tag | `string` | Vocabulary in `template.tags`, per item in `item.tags`. |
| Image | `template.images` | `imageId → data URL`, deduplicated by content hash. |

## 2. Repository layout

```
src/
  Main.tsx                 Entry point: StrictMode → AntdThemeProvider → antd App → App
  App.tsx                  Toolbar, view switching (Inventory | Templates | Library), dark mode, settings
  Schemas/                 Zod schemas and inferred types (single source of truth for data shapes)
    TemplateSchema.ts
    SaveSchema.ts
    CatalogSchema.ts       Online template catalog (index.json)
  Domain/                  Pure functions, no React, no I/O. Most logic and tests live here.
    Counters.ts            Variants, counter evaluation, roles, unique/obtained, missing
    CreateSave.ts          createSave, createSaveItem, createTemplate
    UpgradeSave.ts         upgradeSave (template version migration of a save)
    TemplateEdits.ts       Immutable template edit operations (upsert/delete/rename/move…)
    Validation.ts          validateTemplate: cross-reference checks beyond the Zod shape
    Catalog.ts             getCatalogStatus, filterCatalog, catalogFileUrl (online templates)
    LibrarySearch.ts       filterSaves, filterTemplates (Library search fields)
    Browse.ts              Filtering + sorting for the item grid, sort options
    Search.ts              Fuse.js index and query
    EffectiveTags.ts       Tag difference model (template tags − removed + custom)
    Exchange.ts            Exchange list entries, suggested amounts, image tiles and image layout
    Materials.ts           Materials list: needed (planned × per item) and gathered amounts
    BulkEdits.ts           setCounterForItems: one counter value for many selected items
    HiddenItems.ts         Items the user hid in a save, the virtual Hidden category
    AmountImport.ts        Amount import files: parsing, counter targets, suggestions, importAmounts
    Ids.ts                 slugify, uniqueId, newUuid, bumpVersion, compareVersions
    TestFixtures.ts        Shared fixtures for tests
  Storage/
    Database.ts            IndexedDB schema and CRUD
    UseAutosave.ts         Debounced save hook with flush on page hide/unmount
  Files/
    FileFormat.ts          Extensions, parseFileText (format detection + Zod), serialize
    FileIo.ts              downloadBlob / downloadFile (File System Access API or download link),
                           copyImageToClipboard, readFileText
    OnlineCatalog.ts       Catalog URL, fetchCatalog, fetchCatalogTemplate
  Images/
    ImageInput.ts          File from drag-and-drop / clipboard
    ImageResize.ts         Validation, resize to 128 px WebP, size limits, hashing
    RenderExchangeImage.ts Draws the exchange list PNG on a canvas
  Components/              Reusable UI pieces
    ItemBrowser.tsx        Shared toolbar (category, search, sort, filters) + grid
    VirtualGrid.tsx        Virtualized responsive card grid
    ItemCard.tsx           Item card and CounterRows (counter steppers / obtained checkbox)
    CounterStepper.tsx     "− [n] +" input; shift-click = ±10
    AttributeBadges.tsx, TagEditor.tsx, ImageDropZone.tsx, ImagePreviewDialog.tsx
    MaterialList.tsx       The materials one item needs (read-only list)
    UseSearchIndex.ts      Rebuilds the Fuse index only when searchable text changes
  Views/                   Screens
    Library.tsx            Lists, import/export, create, delete
    InventoryEditor.tsx    Save editor
    SaveItemDrawer.tsx     Save item details (amounts, tags, notes)
    TemplateEditor.tsx     Template editor with tabs
    TemplateItemDrawer.tsx Template item editor (incl. unique, defaults, image)
    StructureEditors.tsx   Categories, variants, attributes, tags tabs
    CountersEditor.tsx     Counters tab
    CounterProfilesEditor.tsx  Counter profiles, shown in the Counters tab
    UpgradeDialog.tsx      Save upgrade preview
    OnlineTemplatesDialog.tsx  Online template list: install and update
    ExchangePanel.tsx      Exchange list side panel: entries, quick fill, image options, copy / save PNG
    MaterialsPanel.tsx     Materials list side panel: needed / gathered per material
    MaterialsEditor.tsx    Materials tab of the template editor
    SetCounterDialog.tsx   Set counter dialog of the inventory selection mode
    ImportAmountsDialog.tsx  Import amounts dialog: name field, number field -> counter mapping, preview
  Localization/
    I18n.ts                i18next setup, supported languages, stored language, setLanguage
    I18next.d.ts           Type augmentation: translation keys are checked by tsc
    Messages.ts            translateMessage / translateError for coded messages from non-UI code
    Locales/En.ts          English texts (reference language; defines the Translation type)
    Locales/Fi.ts          Finnish texts (typed as Translation)
  Popups/                  AboutPopup.tsx, SettingsPopup.tsx (language)
  Types/LocalizedMessage.ts  LocalizedMessage, LocalizedError, createMessage, formatMessage
  Context/AntdThemeContext.tsx   Light/dark theme, antd locale and app-wide antd defaults (autofill off)
  Utilities/UseLocalStorage.tsx  JSON localStorage helper
  Utilities/Version.ts     App version and name from package.json, SemVer check
  TestSetup.ts             jest-dom, fake-indexeddb, matchMedia/ResizeObserver stubs
  TestPwaRegisterStub.ts   Test stand-in for virtual:pwa-register/react
scripts/
  BuildPaliaTemplates.ts   Node CLI: builds the Palia sample templates from the wiki
  PaliaParsers.ts          HTML table and item page parsers, template builders (pure, tested)
  MajiMarketItems.ts       Maji Market item names (from paliatracker.com) and shop order
  PaliaParsers.test.ts
  SampleImages.ts          Image conversion and ordering for the sample templates (128 px WebP, repeatable; tested)
  BuildCatalog.ts          Node CLI: validates the template repository, writes the online catalog site
  CatalogBuilder.ts        Pure catalog builder, layout checks and HTML listing (tested)
  CatalogBuilder.test.ts
  CaptureScreenshots.ts    Node CLI: retakes the user manual screenshots with headless Chrome
docs/
  PLAN.md                  Design document (implemented)
  AMOUNT_IMPORT.md         Amount import: requirements, file structure and rules
  USER_MANUAL.md           End-user manual
  TECHNICAL_MANUAL.md      This file
  images/manual/           Screenshots for the user manual (npm run screenshots)
```

Sample data is **not** in this repository. It lives in the separate template repository `game-item-tracker-data` (one folder per first letter, then per game: `P/Palia/`). `npm run build-samples` writes to `../game-item-tracker-data/P/Palia` by default.

## 3. Architecture

```mermaid
flowchart TD
    subgraph UI["UI (React)"]
        App --> Library
        App --> InventoryEditor
        App --> TemplateEditor
        InventoryEditor --> ItemBrowser
        TemplateEditor --> ItemBrowser
        ItemBrowser --> VirtualGrid --> ItemCard
    end
    subgraph Domain["Domain (pure functions)"]
        Counters
        Browse
        Search
        CreateSave
        UpgradeSave
        TemplateEdits
        Validation
        EffectiveTags
    end
    subgraph IO["I/O"]
        Database[(IndexedDB)]
        FileFormat
        FileIo
        Images
    end
    Schemas[Zod schemas]
    UI --> Domain
    UI --> IO
    FileFormat --> Schemas
    Domain --> Schemas
```

Layering rules:

- `Schemas` depends on nothing but Zod. Types are inferred from the schemas (`z.infer`); do not declare parallel hand-written types.
- `Domain` contains pure, synchronous functions that take and return plain data. They never mutate their input; every edit returns a new object. No React, no IndexedDB, no DOM.
- `Storage`, `Files` and `Images` do I/O.
- `Views` own document state; `Components` are reusable and get data through props.

### 3.1 State flow

There is no global store. Each editor view loads its document into `React.useState` and writes it back with `useAutosave`.

```mermaid
sequenceDiagram
    participant User
    participant View as InventoryEditor
    participant Domain
    participant Autosave as useAutosave
    participant DB as IndexedDB
    View->>DB: getSave(saveId), getTemplate(id, version)
    User->>View: click "+" on a counter
    View->>Domain: setCounterValue(template, saveItem, variant, counter, value)
    Domain-->>View: new SaveItem
    View->>View: setSave({...save, updatedAt, items})
    View->>Autosave: new save reference
    Autosave->>DB: putSave(save) after 500 ms idle (or on pagehide/unmount)
```

- `InventoryEditor`: `useAutosave(save, putSave)` with the default 500 ms delay. It also finds the newest stored version of the save's template to offer an upgrade.
- `TemplateEditor`: `useAutosave(template, putTemplate, 1500)`. Templates can carry megabytes of images, so they are written less often.
- Before exporting, the views call the `flush()` returned by `useAutosave` so the stored copy matches the file.

`App.tsx` keeps the current view, open save id and open template key in localStorage (`view`, `openSaveId`, `openTemplate`, `darkMode`). The UI language is stored under `language` by `Localization/I18n.ts`. `ItemBrowser` remembers category/sort/filters per document under `browser:save:<saveId>` and `browser:template:<templateId>`.

## 4. Data formats

All files are UTF-8 JSON, pretty-printed with two spaces (`serialize`). Every file has `format` and `schemaVersion` (currently `1` for both). The schemas in `src/Schemas` are authoritative; this section summarizes them.

### 4.1 Template

```ts
type Template = {
    format: "game-item-tracker/template";
    schemaVersion: 1;
    templateId: string;          // UUID, stable across versions
    version: string;             // "MAJOR.MINOR.PATCH"
    game: string;
    name: string;
    description?: string;
    updatedAt: string;           // ISO 8601
    attributeDefs: AttributeDef[];
    counterDefs: CounterDef[];
    variantDefs: VariantDef[];
    materials?: Material[];      // what items are made from (section 5.9)
    materialsLabel?: string;     // replaces "Materials" on the save's button and panel; not translated
    tags: string[];              // tag vocabulary
    categories: Category[];
    defaultCategoryId?: string;  // selected in the item browser until the user picks a category (first open)
    items: TemplateItem[];
    images: Record<string, string>;            // imageId -> data URL (WebP/PNG)
    source?: { name: string; url: string; license?: string };
};

type AttributeDef = {
    key: string; label: string; min: number; max: number; step?: number;
    levels?: { value: number; label: string; color?: string }[];
};

type CounterDef = {
    key: string; label: string;
    kind: "manual" | "computed";
    sumOf?: string[];            // computed only: keys of MANUAL counters
    role?: "owned" | "target" | "planned";   // at most one counter per role; planned = how many to make (5.9)
    variants?: string[];         // omitted = applies to all variants
    max?: number;                // manual only, integer >= 0; 1 shows a checkbox instead of a stepper
    readOnly?: true;             // manual only: value = item.defaults[key] ?? 0, not editable or stored in saves
    maxFrom?: string;            // manual only, not with max: the maximum is the item's value of this read-only counter
    requires?: string;           // manual only: counts and can be changed only while this other manual counter is > 0
    order: number;
};

type VariantDef = { key: string; label: string; order: number };

type Material = { id: string; name: string; imageId?: string; order: number };

type CounterOverride = {
    use?: "hidden" | "off";      // hidden: in effect (value, role, progress) but not shown; off: not used (0, no role)
    value?: number;              // manual only: fixed value; read-only for the items, not stored in saves
    max?: number;                // manual only: replaces max / maxFrom for the items
};

type CounterProfile = { key: string; label: string; overrides: Record<string /* counterKey */, CounterOverride> };

type Category = {
    id: string; name: string; order: number; parentId?: string;
    counterProfile?: string;     // profile key for the category's items; child categories inherit it
};

type TemplateItem = {
    id: string; categoryId: string; name: string; description: string;
    aliases?: string[];          // other names (e.g. the in-game name); the amount import matches them (5.12)
    imageId?: string;
    attributes: Record<string, number>;
    tags: string[];
    variants?: string[];         // omitted = all variantDefs
    defaults?: Record<string, number>;   // manual counter key -> initial value in new saves (the fixed value of a read-only counter)
    unique?: true | string[];    // true = every variant unique; list = those variant keys
    deprecated?: boolean;        // removed from the game, kept for old saves
    counterProfile?: string;     // profile key; wins over the category's profile
    materials?: Record<string, number>;  // material id -> amount one of this item needs (integer >= 1)
};
```

`Template` also has an optional `counterProfiles?: CounterProfile[]`. The profile, material and alias fields are optional, so they were added without a `schemaVersion` bump.

Keys and ids (`key`, `id`, `categoryId`, `parentId`, variant keys) must match `/^[a-z0-9][a-z0-9_-]*$/i`.

### 4.2 Save

```ts
type Save = {
    format: "game-item-tracker/save";
    schemaVersion: 1;
    saveId: string;
    name: string;
    template: { templateId: string; version: string; name: string; game: string };
    updatedAt: string;
    items: Record<string /* itemId */, SaveItem>;
    gathered?: Record<string /* materialId */, number>;  // materials list: amounts gathered; omitted when empty
    bundle?: Template;           // optional embedded template ("Export with template")
};

type SaveItem = {
    counts: Record<string /* variantKey or "_" */, Record<string /* counterKey */, number>>;
    notes: string;
    removedTags: string[];       // template tags the user removed
    customTags: string[];        // tags the user added
    obtained?: string[];         // variant keys ("_" when no variants) of obtained unique variants
    hidden?: true;               // the user hid the item: shown only in the virtual Hidden category (5.11)
    orphan?: { name: string; removedIn?: string }; // item deleted from the template; display name + version that removed it
};
```

- Computed counters are **never stored**. They are evaluated on read.
- Items of a template without `variantDefs` use the variant key `"_"` (`noVariantKey` in `Counters.ts`).
- Missing entries mean 0 / empty. Code must use `getSaveItem(save, id)` or handle `undefined`.
- `obtained` is omitted when empty, `hidden` when the item is not hidden, and `orphan` is removed when undefined, to keep files small and diffs stable.
- `bundle` is never stored in IndexedDB (`putSave` strips it); on import it is stored as a template if that version is missing.

### 4.3 Example (fish item with a unique starred variant)

Template item:

```json
{
    "id": "ancient-cloudminnow",
    "categoryId": "temple-of-the-gales",
    "name": "Ancient Cloudminnow",
    "description": "A legendary minnow ...",
    "imageId": "3f2a...",
    "attributes": { "rarity": 5 },
    "tags": ["Location: Temple of the Gales", "Time: Any time", "Bait: No bait", "Quest: Main Quest"],
    "unique": ["starred"]
}
```

Save item:

```json
{
    "counts": { "normal": { "inventory": 1, "target": 2 } },
    "notes": "Caught during rain.",
    "removedTags": [],
    "customTags": [],
    "obtained": ["starred"]
}
```

## 5. Domain logic

### 5.1 Variants and counters (`Counters.ts`)

| Function | Behavior |
|---|---|
| `getItemVariants(template, item)` | Variants that apply to the item in `order`. Without `variantDefs`: one anonymous variant `"_"`. |
| `counterAppliesTo(counter, variantKey)` | `true` when `counter.variants` is empty/omitted or contains the key. |
| `getVariantCounters(template, variantKey, item?)` | Counters shown for a variant, sorted by `order`. With the item, the counters its profile hides or turns off are left out. |
| `hasVisibleCounters(template, item)` | Any variant of the item shows a counter. |
| `findRoleCounter(template, role, item?)` | The counter with role `owned` or `target`; with the item, `undefined` when its profile turns that counter off. |
| `getCounterValue(template, saveItem, variant, counter, item?)` | Manual: stored value or 0. Read-only manual (needs `item`): `item.defaults[key]` or 0, whatever the save holds. Computed: sum of its `sumOf` manual counters that apply to the variant. Unique variant (needs `item`): owned-role counter = 1 if obtained else 0, target-role counter = 1, all others 0. Counter profile (needs `item`): an *off* counter is 0 (and is left out of sums), a fixed `value` wins over everything else, and a stored value is capped at the profile's `max`. Pass the item wherever it is known. |
| `isRequirementUnmet(template, def, saveItem, variant, item?)` | The counter `requires` another counter that is 0 for the variant (or does not apply to it, or is turned off for the item). The counter then counts as 0 and is locked; a stored value is kept and counts again once the requirement is met. Not recursive: the required counter cannot have a requirement of its own. |
| `getItemCounterTotal(...)` | `getCounterValue` summed over the item's variants. Used by counter sorts and the *counter above zero* and *counter at zero* filters. For an `acrossVariants` counter this is its value (`getCounterValue` gives each variant's share). |
| `isAcrossVariants(def)` | A computed counter with `acrossVariants`. `getVariantCounters` leaves it out of the variant rows (except for templates without variants, where it is an ordinary row counter), and the per-variant sort options (`counter:<key>@<variant>`) skip it. |
| `getItemCounters(template, item)` | The `acrossVariants` counters an item shows once, below its variant rows (`CounterRows` in `ItemCard.tsx`); empty for templates without variants. |
| `getMissing(template, item, saveItem)` | Σ over variants of `max(0, target − owned)`; `undefined` if either role is missing or turned off for the item. |
| `getCounterMax(template, def, item?)` | The maximum of a manual counter: the `max` of the item's counter profile, else the item's value of its `maxFrom` counter (needs `item`), else `max`; `undefined` = no limit. |
| `clampCounter(def, value, max = def.max)` | Rounds; clamps to `[0, max]`. |
| `setCounterValue(template, saveItem, variant, counter, value, item?)` | Sets a manual counter, clamped to `getCounterMax` (pass the item for `maxFrom`); ignores computed and read-only counters, counters the item's profile turns off or fixes, counters whose requirement is unmet, and counters that don't apply to the variant. |
| `isEditableCounter(def)` | A manual counter that is not read-only: the user can change it, and saves store it. |
| `isEditableForItem(template, def, item)` | `isEditableCounter` and the item's profile neither turns it off nor fixes its value. Use it wherever an item is known. |
| `getCounterProfile(template, item)` | The profile in effect: `item.counterProfile`, else the nearest category up the parent chain with one (`getCategoryProfileKey`, cached per template object in a `WeakMap`, which is safe because templates are immutable). |
| `getCounterOverride(template, def, item)` / `isCounterOff` / `isCounterVisible` | The item's override of one counter, and whether it is off / neither hidden nor off. |
| `isVariantUnique(item, variantKey)` | `item.unique === true` or the list contains the key. |
| `hasUniqueVariants(template, item)` | Any of the item's variants is unique. |
| `isObtained` / `setObtained` | Read/write `saveItem.obtained`. `setObtained` removes the field when it becomes empty. |
| `commonCounters()` | Preset: Inventory, Placed, Storage, Total (= Inventory + Placed + Storage, owned), Target (target), Tradeable. |

**Counter profiles.** A profile changes counters per item without new counter definitions, e.g. Palia stickers: Premium stickers are owned once (Amount max 1, Total hidden, hidden Target fixed at 1), Default stickers have no counters at all. Profiles are named and shared, so several categories use one set of rules, and an item can override its category. *Hidden* keeps the counter in every calculation (progress, missing, sorting, exchange); *off* removes it, so an item whose owned or target counter is off has no progress bar and no missing value, and a `counter:` sort gives it no value (it sorts last). Stored values of a counter that a profile turns off or fixes stay in the save; they are ignored, not discarded.

Why computed counters are limited to sums of manual counters: no cycles, no evaluation order, no formula parser. If weights or subtraction are ever needed, extend `CounterDef` and `getCounterValue` together with `validateTemplate`.

### 5.2 Unique items

Added after the initial release (PR #2). The request was: an item can be marked unique in the template; its counters are then disabled in the save and the user can mark it obtained. The Palia example: the **starred** Ancient Cloudminnow is unique, the normal one is not.

Design:

- `TemplateItem.unique?: true | string[]`, so either the whole item or chosen variants are unique.
- `SaveItem.obtained?: string[]` stores the obtained variant keys (`"_"` for items without variants).
- A unique variant behaves as **target 1, owned 1 when obtained** in `getCounterValue`. Progress bars, `getMissing`, sorting and filters therefore work without special cases.
- `createSaveItem` does not write defaults for unique variants.
- `deleteVariant` removes the variant from `unique` lists too.
- `upgradeSave` treats `obtained` as user data and, with `discardHidden`, drops obtained keys of removed variants.
- `validateTemplate` reports unique keys that are unknown or not among the item's variants.
- UI: `CounterRows` in `ItemCard.tsx` renders a checkbox and a gold *Unique* tag instead of steppers; `TemplateItemDrawer.tsx` has the *Unique* switch and variant checkboxes.
- The Palia generator marks the starred Ancient Cloudminnow unique (`uniqueStarredFish` in `PaliaParsers.ts`).

### 5.3 Tags (`EffectiveTags.ts`)

Effective tags = `(item.tags − saveItem.removedTags) ∪ saveItem.customTags`.

Storing the difference instead of a copy means tags added in a newer template version appear for the user, while tags the user removed stay removed. `setEffectiveTags(item, saveItem, tags)` converts a full tag list back into the difference.

**Tag format.** Tags are free text, but a tag that names a property and its value should be written as `Name: value`: the name capitalized, then a colon and one space, e.g. `Location: Kilima Lake`, `Bait: Worm`, `Source: Lantern Night`. This is more readable in tag chips and filters than the older `name:value` style (`location:Kilima Lake`), so prefer it in new templates, generated samples (`scripts/`), test data and documentation examples. Plain flag tags without a value (e.g. `tradeable`) stay as they are. Older templates may still contain `name:value` tags; nothing in the app parses the prefix, so both styles keep working.

### 5.4 Creating saves and templates (`CreateSave.ts`)

- `createSave(template, name)` creates a `SaveItem` for every non-deprecated item, applying `item.defaults` to each applicable, non-unique variant. Defaults of read-only counters, and of counters the item's profile turns off or fixes, are not copied: their value is read from the template, so a newer template version changes it in every save.
- `createTemplate(name, game)` returns an empty template at version `1.0.0` with no counters, variants or categories.

### 5.5 Template upgrades (`UpgradeSave.ts`)

`upgradeSave(save, oldTemplate, newTemplate, { discardHidden? })` returns `{ save, summary }`.

| Case | Result |
|---|---|
| Item deleted from the template | **Always kept**, with or without user data; `orphan: { name, removedIn }` set (`removedIn` = the new version); listed in `removedItems`. Already orphaned items keep their original `removedIn`. Their values are never discarded, not even with `discardHidden`. |
| Item deprecated, has user data | Kept; listed in `deprecatedItems` |
| Item deprecated, no user data | Dropped |
| Orphaned item comes back | `orphan` cleared |
| New item | `createSaveItem` |
| New counter or variant | Its default filled in where no value exists |
| Template gets variants (had none) | Values and the obtained mark stored without a variant (`"_"`) move to the item's first variant (`moveToFirstVariant`); a value already stored for that variant wins |
| Removed material | Its `gathered` amount kept (hidden) unless `discardHidden` |
| Removed counter or variant | Values kept (hidden) unless `discardHidden`; `removedCounterData` / `removedVariantData` count the non-orphan items with values > 0 (or obtained marks) for each |
| Different `templateId` | Throws |

"User data" (`hasUserData`) = notes, custom or removed tags, obtained marks, a hidden mark, or any count > 0. The hidden mark is kept by upgrades like the rest of the save item. Upgrades go forward only; the UI offers the newest stored version (`compareVersions`).

Orphaned items are only dropped by the user: `getRemovedItemIds(save)` lists them and `removeSaveItems(save, ids)` removes them. `InventoryEditor` shows a warning banner while a save has orphaned items; its *Review…* dialog removes them one by one or all at once, each behind a `Popconfirm`.

`UpgradeDialog` shows removed counters and variants in a warning `Alert` with the affected item counts. When *Discard the hidden values* is ticked and any of those counts is above zero, the OK button turns red and a `modal.confirm` asks before the upgrade is applied.

### 5.6 Template editing (`TemplateEdits.ts`)

All functions are immutable. Use them from the UI instead of editing nested objects inline; they keep references consistent:

- `upsertItem`, `deleteItem`, `addImage`, `pruneImages` (drops images no item uses)
- `deleteCategory(template, id, moveTo)` moves items and child categories; child categories keep the profile they inherited; a deleted default category is cleared
- `deleteCounter` also cleans `sumOf`, `requires`, `maxFrom`, item `defaults` and counter profile overrides
- `upsertCounterProfile`, `setCounterOverride` (drops empty fields, and `value`/`max` of an *off* override), `deleteCounterProfile` (clears category and item references)
- `deleteVariant` also cleans counter `variants`, item `variants`, `unique` lists and defaults
- `upsertMaterial`, `deleteMaterial` (removes the material from item `materials`); `pruneImages` keeps material images
- `deleteAttribute`, `renameTag` (merges on collision), `deleteTag`, `countTags`
- `moveOrdered(list, index, ±1)` reorders and renumbers `order`
- `newVersion(template, "major" | "minor" | "patch")` copies with a bumped version
- `touch(template)` updates `updatedAt`

### 5.7 Validation (`Validation.ts`)

Zod checks shape. `validateTemplate(template): ValidationIssue[]` checks consistency: duplicate ids and keys; unknown or self parent categories; at most one counter per role; computed counters must sum ≥ 1 existing **manual** counter and have no `max`, `maxFrom` or `readOnly`, and one with `acrossVariants` has no `variants` limit; only computed counters have `acrossVariants`; manual counters have no `sumOf`, a `maxFrom` refers to another read-only manual counter and is not combined with `max`, and a `requires` refers to another manual counter without a requirement of its own (computed counters cannot have one); counter, item and unique variant references exist; unique variants belong to the item; attribute `min ≤ max` and item values within range; item category and image references exist; defaults refer to manual counters; counter profile keys are unique, overrides refer to existing counters and give no `value` or `max` to computed counters, and category and item profile references exist; material ids are unique, material images exist and item `materials` refer to existing materials; `defaultCategoryId` refers to an existing category.

The template editor shows issues in the *Details* tab and asks for confirmation before exporting an invalid template. The sample generator refuses to write templates with issues.

### 5.8 Browsing, sorting and search (`Browse.ts`, `Search.ts`)

`browseItems(template, save | undefined, options)` filters and sorts for the grid:

1. Category filter (with descendants, `getCategoryWithChildren`).
2. Search filter (`searchRanks` map from Fuse).
3. In saves, deprecated items without save data are hidden. Items the user hid (`SaveItem.hidden`) are left out, unless `categoryId` is `hiddenCategoryId`, which shows only them (section 5.11).
4. Filters (saves only): `missingOnly`, `counterAboveZero`, `counterZero`, `withNotes`, `tags` (all required).
5. Sort, then a stable tie-breaker (name, then id). Items without a sort value always go last. `relevance` ignores the direction.

Sort keys: `name`, `relevance`, `missing`, `attr:<key>`, `counter:<key>` (summed over variants), `counter:<key>@<variant>`. `getSortOptions` lists those that apply.

Search (`Search.ts`): Fuse.js over `name` (weight 3), `tags` (2), `description` (1), `notes` (1); `threshold: 0.35`, `ignoreLocation: true`. `useSearchIndex` rebuilds the index only when searchable text changes, so counter edits don't re-index. The query is debounced by 150 ms in `ItemBrowser`.

Performance target from the design: 10,000 items; search and sort within about 50 ms in Node (covered by a test in `Browse.test.ts`).

### 5.9 Materials list (`Materials.ts`)

Requested as a generic way to see what to gather for things the user wants to make (the Palia example: tints and their ingredients). The template lists the materials, each item says how many of each one needs, and the user sets a **planned** counter; the materials list in the save shows the totals and lets the user enter what they have gathered.

- **Template**: `template.materials` (`{ id, name, imageId?, order }`) and `TemplateItem.materials` (material id → amount for one item). A counter with role `planned` (at most one, any kind) is how many of the item the user plans to make or get. Materials are separate from items on purpose: ingredients are often not tracked in the same template.
- **Save**: `save.gathered` (material id → amount) is the only stored part. It is save-level, not per item, because one material serves many items.
- `getMaterialNeeds(template, save)`: for each material in `order`, `needed = Σ over items of planned × item.materials[id]`, where planned is the `planned` counter summed over the item's variants (`getItemCounterTotal`; a counter profile that turns it off gives 0). Each need lists its `uses` (item, planned, amount per item). Materials neither needed nor gathered are left out; gathered ones stay listed so the user can clear them.
- `isMaterialComplete` = gathered ≥ needed. `setGathered` rounds and clamps to ≥ 0 and removes zero entries (and the field when empty); `clearGathered` resets all.
- `template.materialsLabel` (optional, `getMaterialsLabel` trims it and treats blank as unset) replaces the translated *Materials* text on the toolbar button and as the panel title, e.g. *Ingredients*. It is template data, so it is **not translated** (section 9.2); the Materials tab says so next to the input.
- `hasMaterialsList(template)`: the template has materials and a `planned` counter. Only then does `InventoryEditor` show the **Materials** toolbar button; its badge counts materials still short.
- UI: `MaterialsPanel.tsx` is a side column like the exchange panel (the two are exclusive): per material the image, name, needed amount (tooltip: the items that need it), a *Gathered* stepper and a check mark when enough, or how many are missing. A summary with a progress bar, *Hide gathered* (remembered in localStorage as a UI preference) and *Clear gathered* (confirmed). The template editor has a **Materials** tab (`MaterialsEditor.tsx`: names, images in a modal, order, delete) and the item drawer a *Materials for one* list. `SaveItemDrawer` shows the item's materials (`MaterialList.tsx`).

### 5.10 Setting a counter for selected items (`BulkEdits.ts`)

Requested as: set a chosen counter for chosen items to a specific value.

- `getBulkCounters(template)`: the counters offered, i.e. the editable manual counters (`isEditableCounter`) in `order`. `getBulkVariants(template, counter)`: the template's variants the counter applies to (empty without `variantDefs`).
- `setCounterForItems(template, save, itemIds, counterKey, value, variantKey?)` returns `{ save, changed, skipped }`. For each item it calls `setCounterValue` for the target variants, so the value is rounded and clamped to the item's maximum (`getCounterMax`: counter profile `max`, else `maxFrom`, else `max`). The targets (`getTargetVariants`) follow what the item's cards show and allow: an item is skipped when its counter profile (its own or inherited from a category) hides, turns off or fixes the counter, and a variant when the counter does not apply to it, it is not `variantKey`, it is unique, or the counter's requirement is unmet. `changed` lists items set for at least one variant, `skipped` the others (also unknown items and computed or read-only counters). Without changes the same save object is returned (no autosave).
- `getBulkTargets(...)` gives the same `changed` / `skipped` split without editing, for the dialog's preview. `getBulkMax(template, itemIds, counterKey)` is the highest effective maximum among the items, or `undefined` when any of them has no limit.
- UI: the **Select** toolbar button of `InventoryEditor` turns on selection mode. The selection is a `Set` of item ids in `InventoryEditor` state only, cleared when another save opens; it is not stored. In selection mode `ItemCard` gets `selected` and `onSelect`: it shows a checkbox, a click selects instead of opening the drawer, and a shift-click selects the range between the last clicked card and this one among the items the grid shows (`onItemsChange`). *Select shown* adds the shown items. `SetCounterDialog` previews with `getBulkTargets`, so its counts are what *Set* does. Its value field follows `getBulkMax` of the changed items, falling back to the counter's `max` when no item changes: a checkbox like `CounterStepper` when that is 1, otherwise a number field limited to it. So a profile that raises a `max: 1` counter gives a number field, and profiles that give an unlimited counter `max: 1` give a checkbox. A value kept from a previously chosen counter is capped at the new maximum.

### 5.11 Hidden items (`HiddenItems.ts`)

Requested as: let the user hide specific template items; a hidden item moves to a *Hidden* category and shows only there, and unhiding puts it back into its original category.

- **Save only.** `SaveItem.hidden?: true` is user data, like `obtained`; the template and its `categoryId` are never changed, so unhiding needs nothing to restore and a template upgrade cannot lose the original category. `setItemHidden` removes the field when the item is shown. The template editor has no hidden items.
- **Virtual category.** `hiddenCategoryId` (`"@hidden"`) is a category selector value, not a template category; real category ids cannot start with `@`. `browseItems` with a save leaves hidden items out of every category, *All categories* included, and with `hiddenCategoryId` shows only the hidden ones (search, filters and sorting still apply). `ItemBrowser` subtracts hidden items from the category counts and adds *Hidden (n)* at the end of the selector while there are hidden items or that category is selected (it stays selected after its last item is shown again, so the view does not jump).
- **Only browsing changes.** A hidden item keeps its counters, so the materials list (its planned counter), exchange entries already in the list and the template's item count still include it. Quick fill and *Select shown* use the items the grid shows, so they follow the selected category.
- `setHiddenForItems(template, save, itemIds, hidden)` returns `{ save, changed }` (unknown items are ignored; without changes the same save object is returned). `countHiddenItems(template, save)` counts hidden template items.
- UI: the `SaveItemDrawer` header has *Hide* / *Unhide* and an info banner while the item is hidden; the selection bar of `InventoryEditor` has *Hide* and *Unhide* for the selected items, which clears the selection because the items leave the grid.

### 5.12 Importing amounts (`AmountImport.ts`)

Requested as: import item amounts from a file holding a JSON array of objects; objects whose item does not exist are skipped; the user assigns each numeric field to counters in a tag box; the template's constraints apply (read-only counters unaffected, amounts above the maximum set to the maximum); `name` is the only required field; numeric fields shown in CamelCase. The requirements and the file structure for users and file producers are in [AMOUNT_IMPORT.md](AMOUNT_IMPORT.md).

- **Not a document format.** The file has no `format` field and is never stored; it only changes counter values of the open save. It is read with `parseAmountImport`, not `parseFileText`, and does not go through the Library import.
- `parseAmountImport(text)` → `{ kind: "file", file: { rows, textFields, numberFields } }` or a coded error (`amountImportMessages`: invalid JSON, not an array, no objects, no text field, no number field). Non-object array entries are dropped. A field is a text field / number field when at least one object has a string / finite number in it (a field can be both); fields keep the order they first appear in.
- **Name field.** Decided: the user picks it from the text fields (`defaultNameField`: `name`, else a case-insensitive `name`, else the first text field), because files from other tools often call it `item`, `title` or `Name`. Matching is by item name (`normalizeName`: trimmed, whitespace collapsed, `toLocaleLowerCase`), not by id, because ids are internal to templates. A name that no item has matches the items with that **alias** (`TemplateItem.aliases`, edited as *Other names* in `TemplateItemDrawer`); names win over aliases, so an alias never takes a row from the item of that name. Decided: aliases live in the template, not in a per-game mapping in the app, because the importer is game-neutral and the template builder knows the game's names. One name may match several items (all are set); a later row with the same name wins.
- `toCamelCase(field)`: display only (upper camel case); splits at non-letters/digits and lower→upper changes. The raw name stays the key of the mapping and is shown in a tooltip.
- `getImportTargets(template)`: one `ImportTarget` per editable manual counter (`getBulkCounters`) and variant it applies to (`getBulkVariants`), key `counter@variant` (`counter@_` without variants). The mapping is `Record<field, targetKey[]>`; the dialog disables a target another field already uses.
- `suggestMapping(template, fields)` pre-fills fields named like a counter key or label (the counter's first variant) or a counter plus a variant key or label in either order, comparing lower-case letters and digits only; each target at most once.
- `importAmounts(template, save, file, nameField, mapping)` → `AmountImportResult` (`save`, `matchedRows`, `unmatchedNames`, `rowsWithoutName`, `changedItems`, `setValues`, `cappedValues`, `ignoredValues`). It writes through `setCounterValue`, so values are rounded and clamped to `getCounterMax`. A value is *ignored* when the cards would not let the user change it (`canImport`, the same rules as `getTargetVariants` in `BulkEdits.ts`: not editable or not visible for the item through its profile, not applicable to the variant or the item lacks it, unique variant, unmet requirement). Targets are applied with counters without `requires` first, so a row can set *Acquired* and *To craft* together. Without changes the same save object is returned.
- UI: `InventoryEditor` has an **Import amounts** toolbar button with a hidden file input; parse errors show as a `message.error`. `ImportAmountsDialog` mounts its content per file so the mapping starts from the suggestions, runs `importAmounts` as the preview (so the counts are exactly what *Import* does) and hands the result to `InventoryEditor`, which sets the save (autosaved like any edit).

## 6. Storage and persistence

IndexedDB database `game-item-tracker`, version 1 (`Database.ts`):

| Store | Key | Value |
|---|---|---|
| `templates` | `[templateId, version]` | `Template` |
| `templateSummaries` | `[templateId, version]` | `TemplateSummary` (name, game, itemCount, updatedAt, lastExportedAt) |
| `saves` | `saveId` | `Save` without `bundle` |
| `saveSummaries` | `saveId` | `SaveSummary` (name, template ref, updatedAt, lastExportedAt) |
| `meta` | string | anything |

- Summaries exist so the Library can list documents without loading items and images.
- `putTemplate(t, exported?)` / `putSave(s, exported?)` write the document and its summary in one transaction. `exported = true` sets `lastExportedAt`; otherwise the previous value is kept. The Library shows *not exported* when `lastExportedAt` is missing or older than `updatedAt`.
- Several versions of one template are kept side by side, so saves on older versions still open.
- `requestPersistentStorage()` calls `navigator.storage.persist()` at startup.
- `useAutosave(value, save, delay = 500)`: debounces; flushes on `visibilitychange` (hidden), `pagehide` and unmount; returns `flush()`. `null` disables saving. A new object reference counts as a change, so always update state immutably.

Changing the database layout requires bumping the version in `openDB` and adding an `upgrade` step; `closeDatabase()` exists for tests.

## 7. Files: import and export

`FileFormat.ts`:

- `parseFileText(text)` → `{ kind: "template" | "save" | "error" }`. It parses JSON, picks the schema by the `format` field (not by file name) and reports up to five Zod issues as `path: message`.
- `fileNameFor(kind, name)` → `slugify(name) + extension`.
- `serialize(value)` → `JSON.stringify(value, null, 2)`.

`FileIo.ts`:

- `downloadBlob(blob, fileName, { description, mime, extension })` uses `showSaveFilePicker` when available (Chromium) and falls back to an `<a download>` link. Returns `false` when the user cancels. `downloadFile(text, fileName, kind)` is the JSON wrapper used for templates and saves.
- `copyImageToClipboard(png)` writes a PNG with `navigator.clipboard.write([new ClipboardItem({ "image/png": png })])`; `canCopyImage()` tells whether the browser supports it. Pass the **promise** of the blob from the click handler: Safari rejects clipboard writes that start after the user gesture has ended.

Import (`Library.tsx`): several files at once; asks before replacing an existing template version or save; imports an embedded `bundle` template when its version is missing; warns when a save's template is missing.

### 7.1 Online templates

Templates are shared through the template repository `game-item-tracker-data` without users touching GitHub:

```mermaid
flowchart LR
    Push["push / merged PR to main<br/>game-item-tracker-data"] --> CI["publish.yml:<br/>npm run build-catalog"]
    CI --> Pages["GitHub Pages<br/>vpksoft.github.io/game-item-tracker-data/"]
    Pages -->|index.json + template files| Dialog["Library → Online templates"]
    Dialog -->|putTemplate| DB[(IndexedDB)]
```

- **Publishing** (data repository, `.github/workflows/publish.yml`): on pull requests and pushes to `main` it checks out this repository's `develop`, runs `npm ci` and `npm run build-catalog -- --data ../data --out ../site`. On `main` it publishes `site` to GitHub Pages. Pull requests only run the checks. A change to the builder in `develop` therefore affects the next data repository run.
- **Builder** (`scripts/BuildCatalog.ts` + `CatalogBuilder.ts`): finds every `*.gitemplate.json` (skipping dot folders), parses it with `parseFileText`, runs `validateTemplate`, checks the `<Letter>/<Game>/<file>` layout (game folder = `template.game`; letter = its first letter, not checked for names starting with a digit) and rejects one `templateId` in two files. Any problem fails the run and writes nothing. Without `--out` it only checks. The output is the template files at their repository paths, `index.json` and an `index.html` listing with download links.
- **Catalog** (`CatalogSchema.ts`): `{ format: "game-item-tracker/catalog", schemaVersion: 1, generatedAt, templates: CatalogEntry[] }`. An entry repeats the template's `templateId`, `version`, `name`, `game`, `description`, `source`, plus `itemCount`, `updatedAt`, `path` (relative to `index.json`, `/`-separated, not URL-encoded) and `size` in bytes.
- **App** (`OnlineCatalog.ts`): the catalog URL is `defaultCatalogUrl` unless `VITE_CATALOG_URL` is set at build time (useful for a local copy of the site). Requests use `cache: "no-cache"` so the GitHub Pages cache (10 minutes) never hides a new version. Downloads go through `parseFileText`, and the template must have the listed `templateId` and `version`. Failures are `LocalizedError`s with `catalogMessages` codes (file format errors keep their `fileMessages` code).
- **Dialog** (`OnlineTemplatesDialog.tsx`): loads the catalog whenever it opens; `getCatalogStatus` compares each entry with the stored summaries (`new`, `installed`, `update`, `older`). Install and update store the template with `putTemplate(template, true)`, because an online copy exists, so it is not marked *not exported*. Saves are not touched; the existing upgrade banner moves them to the new version.
- **Submissions**: the dialog's *Share your own template* link (`templateSubmissionUrl`) opens the data repository's *Submit a template* issue form (`.github/ISSUE_TEMPLATE/submit-template.yml` there), where people attach an exported file without git. A maintainer adds it with a pull request, so the checks above still apply.
- GitHub Pages sends `Access-Control-Allow-Origin: *`, and the app and the data site share the `vpksoft.github.io` origin in production, so there are no CORS issues. The service worker does not cache the catalog; the dialog needs a connection.
- Changing the catalog shape incompatibly: bump `catalogSchemaVersion` only together with a builder change, and remember that installed PWAs keep the old app until they reload; they show *catalogInvalid* in the meantime. Prefer adding optional fields.

## 8. Images

Pipeline (`ImageDropZone` → `ImagePreviewDialog` → `ImageResize`):

1. Input by file picker, drag and drop (`imageFromDataTransfer`) or paste (Ctrl+V in the drawer or `readClipboardImage`).
2. `validateImageFile`: must be `image/*` and ≤ 10 MB.
3. Preview dialog shows original and target size. **Nothing is resized until the user accepts.**
4. `resizeImage`: `createImageBitmap` → canvas, longest side ≤ 128 px, never upscaled (`computeTargetSize`); `encodeWithinLimit` encodes WebP starting at quality 0.85 and steps down until ≤ 64 KB; PNG fallback when WebP encoding is unsupported.
5. `hashImage`: SHA-256 of the output, first 16 bytes as hex = `imageId`. Identical images are stored once in `template.images`.

`ItemCard` renders the data URL directly in an `<img loading="lazy">`; only visible cards exist because the grid is virtualized. (PLAN.md proposed object URLs per card; that was not needed.)

Note: inside an antd `Form`, file inputs get `display: block`, which overrides the `hidden` attribute. `ImageDropZone` hides its input with an explicit CSS rule (PR #4); keep that rule when restyling.

## 9. UI

| View / component | Responsibility |
|---|---|
| `App.tsx` | Toolbar with `Segmented` view switch, theme switch, About. Persists view and open documents. |
| `Library.tsx` | Tables of saves and templates; import, export (optionally with template), new save, new template, delete with confirmation; *vX available*, *template missing* and *not exported* tags; a search field for each table (`LibrarySearch.ts`: every word of the query must appear in the save name or its template name, game and version, or in the template name, game and version, ignoring case); opens the online templates dialog. |
| `OnlineTemplatesDialog.tsx` | Searchable list of the online catalog with Install / Update to vX / Installed per template (section 7.1). |
| `InventoryEditor.tsx` | Loads a save and its template; autosave; *Import amounts* (section 5.12); upgrade banner + `UpgradeDialog`; removed-items banner + review dialog (confirmed removal); export; Exchange toggle; selection mode + `SetCounterDialog` (section 5.10). |
| `MaterialsPanel.tsx` | Materials list side panel (section 5.9): needed and gathered amounts per material, done marks, hide gathered, clear. |
| `MaterialsEditor.tsx` | Template editor *Materials* tab: add, rename, image, reorder, delete materials. |
| `ExchangePanel.tsx` | Exchange list side panel next to the grid (an `<aside>` in `InventoryEditor-body`, not an overlay drawer, so the grid reflows to fewer columns; stacked below the grid under 760 px): entries with amounts, quick fill, image options, preview, Copy image and Save PNG (section 9.1). |
| `SaveItemDrawer.tsx` | Amounts, effective tags editor, notes (committed on blur). |
| `TemplateEditor.tsx` | Tabs: Items, Categories, Counters, Variants, Attributes, Tags, Materials, Details (metadata, version, validation issues). |
| `TemplateItemDrawer.tsx` | Edits a draft copy of an item; *Save* applies it with `upsertItem`. |
| `ItemBrowser.tsx` | Shared toolbar and grid for both editors. Filters only when a save is given. Remembers the category, sort and filters per save or template in localStorage (`stateKey`); without a remembered selection it starts on `template.defaultCategoryId`. |
| `VirtualGrid.tsx` | Rows of N cards (N from container width and a minimum cell width); measures row heights because cards differ by variant count. |
| `ItemCard.tsx` | Card; `CounterRows` renders per-variant steppers, computed values, obtained checkboxes and the progress bar. |
| `CounterStepper.tsx` | `−`/`+` buttons (shift = ±10) and a direct number input; read-only without `onChange`. |

Conventions:

- Components are declared as `let X = (props) => …; X = styled(X)\`…\`; export { X };` and take `BaseProps` (`className`).
- Notifications and confirmations use `App.useApp()` (`message`, `modal`) from antd.
- Dialogs (`Modal`) never make the page scroll: global rules in `index.css` cap the dialog at the window height and scroll `.ant-modal-body`, so the title and buttons stay visible; under 600 px of height, non-centered dialogs start 16 px from the top. A list that scrolls on its own inside a dialog needs a minimum height (e.g. `max(160px, calc(100vh - 360px))` in `OnlineTemplatesDialog`), or it shrinks to nothing in a small window.
- Scrollbars are styled globally in `index.css`: an 8 px rounded thumb without a track (`::-webkit-scrollbar`; Firefox gets `scrollbar-width: thin` and `scrollbar-color`). `updateBackground` in `AntdThemeContext.tsx` sets its colors from the theme tokens as `--scrollbar-thumb` / `--scrollbar-thumb-hover` on `<html>`: `colorPrimaryBorder` / `colorPrimary` in light mode, `colorPrimaryActive` / `colorPrimaryHover` in dark mode (the dark `colorPrimaryBorder` equals the page background). Antd tables set `scrollbar-color`, which disables `::-webkit-scrollbar` in Chromium, so `index.css` resets it for `.ant-table`.
- Cards stop click propagation in counter areas so a counter click doesn't open the drawer.
- Every user-visible text, including `aria-label`s, placeholders and tooltips, comes from `t()` (see 9.2).

### 9.1 Exchange list

A quick list of items the user can give and items they need, shared as a PNG image (e.g. pasted into Discord). Requested as: pick items from a save to give or to request, generate an image of small 100 × 100 squares with the name and amount, no need to store the list, a fast way to make one, PNG rather than WebP for wider support.

```mermaid
flowchart LR
    Card["ItemCard Give / Need toggles"] --> List["App state:<br/>Record&lt;saveId, ExchangeEntry[]&gt;"]
    Fill["ExchangePanel quick fill<br/>(visible items)"] --> List
    List --> Tiles["buildExchangeTiles"] --> Layout["layoutExchangeImage"] --> Canvas["renderExchangeImage<br/>(canvas → PNG blob)"]
    Canvas --> Copy["copyImageToClipboard"]
    Canvas --> Save["downloadBlob (.png)"]
```

- **Data** (`Domain/Exchange.ts`): `ExchangeEntry = { itemId, variantKey, mode: "give" | "need", amount }`, one entry per mode, item and variant (`getEntryKey`). Amounts are whole numbers ≥ 1. Edits (`toggleEntry`, `setEntryAmount`, `removeEntry`, `addSuggestedEntries`) are pure and immutable.
- **Never stored.** `App.tsx` keeps the lists in `useState` by save id, so they survive view switches and are lost on reload. Nothing goes to IndexedDB, the save file or localStorage. Only the image options (columns, theme, scale, give amount source) are kept in localStorage under `exchange:options`, as a UI preference.
- **Suggested amounts** (`suggestAmount`): *need* = target − owned per variant; *give* = owned − target (owned alone when there is no target counter), or the value of a counter the user picks in the panel (e.g. *Tradeable*). A unique variant can only be needed: 1 while not obtained, never given (`canExchange`). Toggling a card adds the suggestion, or 1 when it is 0. Quick fill (`addSuggestedEntries`) adds entries with a suggestion above 0 for the items `ItemBrowser` currently shows (`onItemsChange`), and keeps existing entries unchanged.
- **Template changes**: `InventoryEditor` runs `pruneEntries` on read and before every update, dropping entries whose item or variant is gone or whose variant became unique while offered.
- **Rendering**: `buildExchangeTiles` resolves names, variant labels and image data URLs; `layoutExchangeImage` (pure, tested) places the title, a heading per non-empty section (give first) and the 100 × 100 tiles (8 px gap, 16 px padding, automatic columns = the larger section within 3–8). `Images/RenderExchangeImage.ts` decodes the images, waits for fonts and draws with Canvas 2D at the chosen scale (1× or 2×): rounded tile, image fitted into 50 × 50 px, an amount badge (green = give, blue = need), the name in up to two lines (three without a variant label) and the variant label. Texts are passed in translated, so the image follows the UI language. No new dependencies; the output is always PNG.
- **Performance**: `ItemCard` stays memoized. `groupEntriesByItem` reuses the previous array of items whose entries did not change, and the toggle callback reads the save through a ref, so a toggle or counter edit re-renders only the affected cards.

### 9.2 Localization

The UI is translated with [i18next](https://www.i18next.com/) and `react-i18next`. Supported languages: English (`en`) and Finnish (`fi`).

- **Setup** (`Localization/I18n.ts`): imported once by `Main.tsx` (and `TestSetup.ts`) before rendering. Resources are bundled TypeScript objects, so initialization is synchronous (`initAsync: false`); there is no network loading.
- **Language choice**: the program always starts in English. The browser language is deliberately **not** detected. The user changes the language in the *Settings* dialog (`Popups/SettingsPopup.tsx`, gear button in the toolbar); `setLanguage()` stores it as JSON in localStorage key `language` and calls `i18next.changeLanguage`. An unknown stored value falls back to English. `<html lang>` follows the language.
- **antd texts** (modal OK/Cancel, empty tables, pagination) follow the language through the `locale` of the `ConfigProvider` in `AntdThemeContext.tsx` (`en_US` / `fi_FI`).
- **Texts** live in `Locales/En.ts` (reference) and `Locales/Fi.ts`. Keys are grouped by screen (`library.*`, `templateEditor.*`, `counters.*`…) plus `common.*` for shared words. Interpolation uses `{{name}}`; plurals use the `_one` / `_other` suffixes and a `count` option. Rich text uses `<Trans>` with named components (e.g. `<b>` in `counters.help`).
- **Type safety**: `I18next.d.ts` registers `typeof en` as the resource type, so `t("unknown.key")` fails `tsc`. `Fi.ts` is typed as `Translation` (the English tree with string leaves), so a missing or extra Finnish key fails `tsc` too. `Localization.test.tsx` also checks that both languages use the same `{{placeholders}}`.
- **Non-UI code** (Domain, Files, Images) does not import i18next; scripts and tests use it without the UI. It returns coded messages instead: `validateTemplate` issues, `parseFileText` errors and `validateImageFile` problems are `LocalizedMessage`s (`code`, `params`, English `message`), and image/clipboard failures throw `LocalizedError`. Each module keeps its English templates in one table (`validationMessages`, `fileMessages`, `imageMessages`, `amountImportMessages`), which `En.ts` spreads into `messages.*`. The UI shows them with `translateMessage(t, message)` / `translateError(t, error)`.
- **Template and save contents are never translated**: names, labels, tags and descriptions are user data. This includes `template.materialsLabel`, which overrides a translated UI text; the template editor warns about that. The only exception is the *Add common counters* preset, which `commonCounters(labels)` creates with labels in the current UI language. The sort selector translates only its fixed options (`relevance`, `name`, `missing`).
- Dates in the Library are formatted with `toLocaleString(i18n.language)`.
- Error texts stored in component state when a document is opened (`InventoryEditor`, `TemplateEditor`) stay in the language that was active then.

## 10. Sample templates (Palia)

```bash
npm run build-samples -- --out ../game-item-tracker-data/P/Palia --version 1.0.1
```

- `scripts/BuildPaliaTemplates.ts` (Node, `tsx`): fetches the rendered pages through the MediaWiki API (`/api.php?action=parse&page=Fish|Plushies|Potato_Pods|Bugs|Stickers|Bundles|Artifact_Bundles|Tints|Mushrooms|Wallpaper|Flooring|Roofing|Nameplates&prop=text&format=json&redirects=1`, plus one page per Maji Market, food recipe, Zeki's Prize Wheel, guild store and Lucky Box item; the Prize Wheel items and the food recipes (`Category:Recipes`) are listed with `action=query&list=categorymembers`). Page requests are spaced at least 500 ms apart, and a 429 or 5xx answer is retried after the `Retry-After` wait, because the wiki rate-limits long runs (a full build reads about 500 pages), downloads full-size images, converts them to 128 px WebP with `sharp` (`scripts/SampleImages.ts`: the color of fully transparent pixels is cleared first, because the wiki's CDN re-optimizes its PNGs now and then and changes only those hidden colors; without this, images that need no resizing got new bytes and image ids on every build), sorts the `images` entries by id before writing (`sortImages`; the parallel downloads finish in any order), validates with the Zod schema and `validateTemplate`, and writes `palia-fish.gitemplate.json`, `palia-plushies.gitemplate.json`, `palia-potato-pods.gitemplate.json`, `palia-bugs.gitemplate.json`, `palia-maji-market.gitemplate.json`, `palia-stickers.gitemplate.json`, `palia-zekis-prize-wheel.gitemplate.json`, `palia-guild-store-exclusives.gitemplate.json`, `palia-zekis-wondrous-machine.gitemplate.json`, `palia-bundles.gitemplate.json`, `palia-royal-highlands-artifacts-bundle.gitemplate.json`, `palia-elderwoods-artifacts-bundle.gitemplate.json`, `palia-tints.gitemplate.json`, `palia-food-recipes.gitemplate.json`, `palia-wallpapers.gitemplate.json`, `palia-floors.gitemplate.json`, `palia-roofing.gitemplate.json`, `palia-food-recipe-items.gitemplate.json` and `palia-nameplates.gitemplate.json`.
- Options: `--out <dir>` (default `../game-item-tracker-data/P/Palia`), `--version x.y.z` (default `1.0.0`), `--no-images`.
- **Wiki address**: `paliaWikiBase` in `PaliaParsers.ts` (`https://paliawiki.org`; the wiki moved there from palia.wiki.gg in December 2026, and the old host only redirects). Articles are at `/-/<Page_Title>` (the templates' `source.url`). Images come as absolute CDN URLs (`https://wikis.cdn.nucleus.bot/paliawiki.org/thumb/<File>/<n>px-<File>`); `fullImageUrl` drops the `thumb/` segment and the size part to get the original, and still handles the old relative `/images/thumb/…` form.
- **In-game names**: the templates use the wiki's item names. Where the game names an item differently (`Snowman Plush` is *Festive Snowman Plush* in the game, `Team Frog Tint` is *Team Frog*), `scripts/PaliaGameNames.ts` (`paliaGameNames`, by wiki name) lists the in-game names, and `writeTemplate` adds them to the items as `aliases` (`addGameNames`), so amounts exported by palia_storage_viewer, which writes in-game names, match. Add a name there when such an export reports an unmatched name for an item that is in a template. The treasure chests (exported per rarity as their wiki names) and the Prismatic Pride Wallpaper (exported under its wiki name) need no alias.
- Template ids are fixed constants, so a regenerated template with a higher `--version` imports as an upgrade for existing saves.
- **Always pass a higher `--version` than the one already in the template repository** when regenerating a template that has been published. The default `1.0.0` is only for the first build. Reusing a version number gives two different templates the same id and version, and saves are then not offered the upgrade.
- `scripts/PaliaParsers.ts` holds the pure parsers and builders:
  - **Fish**: categories by location; variants `normal` and `starred`; counters Inventory, Placed (starred only), Total = Inventory + Placed (owned), Target (target) (no Tradeable counter: fish can only be gifted); attribute `rarity` 1–5; tags `Location: …`, `Time: …`, `Bait: …`, `Bundle: …`/`Quest: …`/`Recipe: …`; starred Ancient Cloudminnow is unique.
- **Plushies**: categories from page sections ("Always Available" and "Event" as parents); no variants; counters Placed, Storage, Total = Placed + Storage (owned; no Inventory counter), Target (target), Tradeable; a plushie in several tables becomes one item, with the other sources as `Source: …` tags.
- **Potato Pods**: one Image/Name/Set table; categories by set (Bonsai Pods, Merpods, …); no variants; the plushie counters (Placed, Storage, Total = Placed + Storage, Target, Tradeable); no attributes (the wiki lists no rarity for pods); tag `Set: …`.
- **Bugs**: the "List of Bugs" table; categories by behavior (Flying, Running, Jumping, Dashing), because many bugs live in several locations; the fish variants and counters; attribute `rarity`; tags `Location: …` (one per location), `Time: …` (none when the cell is blank), `Behavior: …`, and `Quest: …`/`Bundle: …` named after the quest or bundle (not the icon type, as with fish). Location typos are fixed in `locationFixes`.
- **Maji Market**: the item names are a fixed list in `scripts/MajiMarketItems.ts`, taken from paliatracker.com (update it when the market gets new items); the data comes from each item's wiki page (`parseWikiItemPage`: portable infobox fields `category`, `group`, `rarity`, `event`, `obtain`, `recipeobtain`, the image and the description quote). Categories are the shops in `majiMarketShops` order; an item goes under the first shop in its "Obtained From" field, or the shop that sells its recipe. No variants; counters Inventory, Placed, Total = Inventory + Placed (owned), Target (target). Tags `Shop: …`, `Type: …` (infobox group or category, or `Recipe`) and `Event: …` (other than Maji Market). The description ends with the shop prices, with the currency read from the cost icon's link (Maji Market Ticket, Lucky Envelope, Gold, …); recipe prices are left out because the wiki lists them as a placeholder "1 Gold". "Abundant" items (waterfall fireworks) have no rarity, as it is not on the 1–5 scale.
- **Stickers**: the Image/Name/… tables, one per section; categories are the sections in page order (Default, Series 1, Premium, Other). The third column is the rarity attribute where the header is Rarity, otherwise the description as `Label: value` (`Chat message: …`, `Cost: …`, `Obtain: …`). No variants or tags; counters Amount, Total = Amount (owned), Target (target). Counter profiles by section (`stickerSectionProfile`): *Series …* keeps the counters; *Default* gets `none` (every counter off: every player has them); the others (Premium, Other) get `single` (Amount max 1, Total hidden, Target hidden with a fixed value of 1).
- **Zeki's Prize Wheel**: the items are the articles in *Category:Obtained from Zeki's Prize Wheel*, read when the template is built, so new prizes need no code change; the data comes from each item page (`parseWikiItemPage`). Categories are the prize bags (the line under "Zeki's Prize Wheel" in "Obtained From", e.g. `Decor Prize Bag`), sorted by name. No variants; the Maji Market counters (Inventory, Placed, Total = Inventory + Placed, Target); tag `Type: …`; the description is the wiki quote. "Abundant" and "Unspecified" rarities are left out.
- **Guild store exclusives**: found by following the wiki: the skills are the links in the level-3 headings of *Weekly Challenges* (`parseWeeklyChallengeSkills`); each skill page links to its guild (`findGuildLink`; Home Tours has none); the guild page's store table (Item/Cost/… headers) gives the store items with their prices (`parseGuildStoreItems`), without the recipe rows (a bold "Recipe" next to the item; the cell text runs together as "Worm FarmRecipe", so a word match does not work); an item is kept when its store price is paid in guild medals only (`isPaidWithMedals`: every cost currency ends in " Medal", so Gold-priced animals, starter packs and fireworks drop out) and its infobox "Obtained From" lists that guild and nothing else (`isOnlyFromGuild`; crafted items have no "Obtained From" and drop out). Item pages are fetched only for medal-priced rows. One category per guild in Weekly Challenges order; the Maji Market counters; tag `Type: …`; the description ends with the store price, with the bundle size when a row sells several (`Bug Catching Guild • 980 Bug Catching Medal`, `Gardening Guild • 10 Gardening Medal for 50`).
- **Zeki's Wondrous Machine**: the machine gives a Lucky Box for a Lucky Coin, and the box holds the prize, so the items are the "Possible Rewards" of the *Lucky Box* page (`parseLuckyBoxRewards`: the `data-item` list entries under each level-3 heading of that section), read on each build; the box itself is not in the template. The data comes from each item page (`parseWikiItemPage`). Categories are the reward sections in page order (Decor, Equipment, Gatherable, Material, Product, Seed); the Maji Market counters; tags `Type: …` where the item has an infobox group; `Wondrous Machine` on every item; `Super Lucky Prize` when the *Super Lucky Prize* page's "Possible Rewards" lists the item (read with the same parser; the list has no headings) or the item's "Obtained From" names it, because the wiki keeps the two lists separately and neither is complete; and `Unique to Wondrous Machine` when the item's "Obtained From" lists only Zeki's Wondrous Machine and the item is not in the Super Lucky Prize (a Lunar Paths reward). The tag names are in `wondrousMachineTags`.
- **Bundles**: the vault bundles of the *Bundles* page (`parseBundleTables`): each level-2 "Vault of …" heading is a vault and each level-3 "… Bundle" heading under it a bundle, with a table whose first header is "Items". A row's item box (`.template-itembox`) gives the name (caption), the image and the amount the bundle needs (`<p class="number">x20</p>`); the "How to Obtain" cell gives the sources (the large text, split at `+` and `&`, e.g. `Mining & Refining`) and the description (its paragraphs). The reward row has no item box, and the "Vault Reward" sections have no item table, so both are skipped. Categories: a parent per vault and a child per bundle, in page order. An item that two bundles ask for becomes two items (the second id gets the bundle name), because each bundle has its own amount. No variants or attributes; counters Placed (`maxFrom: "target"`, so at most the bundle amount, and a checkbox when it is 1), Total = Placed (owned) and a **read-only** Target (target), whose value is the bundle amount in `item.defaults.target`. Tags `Vault: …`, `Bundle: …`, `Source: …`. A bundle that needs a star quality item has an `<img alt="SQ.png">` icon in the item box: the item gets " ★" after its name and the tag `Quality: Star` (the item image is the box's other `img`). This is a marker, not a variant, so saves of earlier versions keep their counts; the item id still comes from the plain name.
- **Royal Highlands and Elderwoods Artifacts Bundle** (two templates from one page): the *Artifact Bundles* page (`parseArtifactBundles`): each level-2 "… Artifacts" heading is a region, each level-3 heading a collection (e.g. *Eloine's Bundle*, *Ancient Artifact Collection*), and each table with an "Items" header one artifact whose rows are its pieces (item box with name and image, then the description). The artifact is named after its pieces with the piece number removed ("Halward's Glass 1" → "Halward's Glass"), because the wiki repeats some level-4 headings and mislabels a table id. The reward row has no item box and is skipped. The build script splits the rows by region into one template each. Categories: a parent per collection and a child per artifact, in page order. No variants or attributes; counters Placed (max 1, the piece placed in the bundle; owned, so the progress bar shows placed / target), Storage, Total = Storage and a read-only Target (target) of 1 for every item. Tag `Collection: …`.
- **Tints**: the "List of Tints" table of the *Tints* page (`parseTints`, headers Image, Name, Ingredients, Colors). Each ingredient is a list entry whose item icon (`span.template-item[data-item]`) gives the name, its bold text the amount and its image the material image. One category; a **material** per ingredient, sorted by name so the materials list is easy to scan (the build script downloads material images under the keys `material:<id>`); each tint's ingredients become its `materials`. No variants or attributes; counters Acquired (max 1, a checkbox: the recipe is known), Inventory (owned) and To craft (**planned**, `requires: "acquired"`), so a save's materials list shows the ingredients for the tints to craft whose recipe is acquired. The description lists the tint's colors; tag `Ingredient: …`.
- **Food Recipes**: one page per article of *Category:Recipes* (`parseRecipePage`): rarity and image from the infobox (`parseWikiItemPage`), the description from the quote cited as *In-Game Item Description* (some pages open with a flavor quote), the starting station (`crafter`) and the infobox ingredient list (`ingredients`). Ingredient names come from the link text, because `data-item` can be a link target (`Fish#list` for *Any Fish*); generic ingredients such as *Any Fish* are materials like any other. Built like Tints (`buildCraftMaterials`, `craftCounters`): one category *Food Recipes* sorted by name, materials sorted by name, counters Acquired, Inventory (owned) and To craft (planned, requires Acquired); attribute `rarity`; tags `Ingredient: …` and `Station: …`. Recipes without ingredients are left out with a warning.
- **Wallpapers**, **Floors** and **Roofing** (three templates, one builder): the item table of the *Wallpaper*, *Flooring* and *Roofing* pages (`parseObtainableTable`, headers Image, Name, How to Obtain; the "How to Obtain" cell is read with `parseItemSources`: a line per source with "•" cost or giver lines, or "Unavailable"). Categories by the kind of the first source (`obtainSourceGroup`): the kind in trailing parentheses (*Secret Puzzle*), the part before " - " (*Accomplishment*), the skill guild stores together as *Guild Stores*, otherwise the shop or place; in name order with *Unavailable* last. One counter, Obtained (max 1, a checkbox, no role: such decor is obtained once and cannot be traded, so Exchange should not suggest it). The description lists the sources and costs; tags `Source: …` and `Villager: …` for villager gifts. No attributes (the page lists no rarity).
- **Nameplates**: the tables of the *Nameplates* page whose first header is Nameplate (`parseNameplateTables`). Categories by the level-3 heading, in page order. The last column tells the source: *How to Obtain* or *Bundle*; *Cost*, where the store is the first link of the sentence above the table; *10 Reacts* … (Home Tours reactions); or only *Image*, where the event is that first link. A nameplate with a picture per tier is one item whose description names the tiers. One counter, Obtained, as for wallpapers. Tags `Accomplishment: …`, `Bundle: …`, `Quest: …`, `Lunar Path: …` or `Source: …` (stores and events). The image is the nameplate's square icon, or the banner of the highest tier when it has no icon of its own. No attributes.
- **Food Recipe Items**: built from the same recipe pages as Food Recipes, without fetching them again (`buildRecipeItemTemplate`): one item per distinct ingredient name, kept as the wiki names it (*Any Fish* is one item, not expanded into every fish). The exception is *Any Mushroom*: the builder reads the mushroom list of the *Mushrooms* page (`parseNamedImageTable`) and lists each mushroom instead, needed by the recipes of *Any Mushroom* and with its image from that list (the `expansions` argument of `buildRecipeItemTemplate`). Category *Common* for ingredients that two or more recipes need and *Special* for those only one recipe needs, with `defaultCategoryId: "common"`. The fish variants Normal and ★ Starred, except for the ingredients without a starred quality in `unstarredRecipeItems` (Plant Fiber, Butter, Flour, Any Salt, …), which only have Normal; counters Amount (per variant, no role) and Total = Amount summed across variants (`acrossVariants`). The description lists the recipes (*Used in: …*); tag `Recipe: …` per recipe; the image is the ingredient icon.
- Generated data is CC BY-SA 4.0 (the Palia Wiki, paliawiki.org; it moved there from palia.wiki.gg in December 2026; game assets © Singularity 6) and is **never committed**.

## 11. Testing

```bash
npm test             # vitest run
npm run test:watch
npm run coverage
```

- Config: `vitest.config.ts` (jsdom, `src/TestSetup.ts`, includes `src/**/*.test.{ts,tsx}` and `scripts/**/*.test.ts`, CSS disabled). It aliases `virtual:pwa-register/react`, which exists only in app builds, to `src/TestPwaRegisterStub.ts`; tests replace it with `vi.mock`.
- `TestSetup.ts` loads `@testing-library/jest-dom`, `fake-indexeddb/auto`, the i18next setup (tests run in English) and stubs `matchMedia` and `ResizeObserver`.
- Shared fixtures: `src/Domain/TestFixtures.ts`.

| Test file | Covers |
|---|---|
| `Domain/Counters.test.ts` | Computed sums, variant limits, clamping, roles, missing, unique/obtained |
| `Domain/CounterProfiles.test.ts` | Profile resolution and inheritance; hidden, off, fixed and capped counters in values, saves, sorting, exchange, validation and edits |
| `Domain/Validation.test.ts` | `validateTemplate` rules and Zod schemas |
| `Domain/SaveLifecycle.test.ts` | `createSave`, `upgradeSave`, effective tags, ids and versions |
| `Domain/TemplateEdits.test.ts` | Edit operations and reference cleanup |
| `Domain/Browse.test.ts` | Search, sorting, filters, 10k-item performance smoke test |
| `Domain/LibrarySearch.test.ts` | Library save and template search |
| `Domain/AmountImport.test.ts` | Amount import file parsing and errors, CamelCase names, targets and suggestions, matching, capping, read-only/profile/unique/requirement rules |
| `Domain/HiddenItems.test.ts` | Hiding and unhiding, browsing with the Hidden category, schema and upgrades |
| `Domain/BulkEdits.test.ts` | Setting one counter for many items: variants, clamping, unique, profiles (off, fixed, hidden, inherited, max), requirements, bulk maximum |
| `Domain/Exchange.test.ts` | Exchange suggestions (variants, unique, counter source), list edits, pruning, tiles, image layout |
| `Images/RenderExchangeImage.test.ts` | Text wrapping, drawing with a fake 2D context, clipboard write |
| `Images/Images.test.ts` | Input extraction, size math, quality step-down (canvas mocked) |
| `Storage/Storage.test.ts` | IndexedDB round trip, file format detection, autosave debounce/flush |
| `Components/Components.test.tsx` | Stepper, counter rows, unique checkbox, browser, drawers, image dialog, counters editor, upgrade dialog, online templates dialog, exchange toggles and panel (rendering mocked), card selection, Set counter dialog, hiding in the drawer, Hidden category, Library search fields, Import amounts dialog |
| `Localization/Localization.test.tsx` | Same keys and placeholders in every language, English default, stored language, coded message translation, settings dialog |
| `scripts/PaliaParsers.test.ts` | Parsers on hand-written HTML fixtures (no wiki content) |
| `Domain/Catalog.test.ts` | Catalog status, search and URLs; catalog and template download with a mocked `fetch` |
| `scripts/CatalogBuilder.test.ts` | Catalog building, error reporting, layout checks, HTML escaping |

Put new logic in `Domain` as pure functions and test it there; add a component test only for UI behavior.

## 12. Build, CI and conventions

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server (`.claude/launch.json` uses port 5173) |
| `npm run build` | `tsc -b && vite build` into `dist` |
| `npm run preview` | Serve the build |
| `npm run lint` / `npm run lint-fix` | Biome lint, format and check |
| `npm run generate-pwa-assets` | Icons from `public/app-icon.png` |
| `npm run build-catalog -- --data <dir> [--out <dir>]` | Validate the template repository and optionally write the online catalog site (section 7.1) |
| `npm run screenshots` | Retake every user manual screenshot into `docs/images/manual` (see the recipe in section 14) |

- CI (`.github/workflows/node.js.yml`): on pushes and PRs to `develop`, Node 26: `npm install`, `npm run build`, `npm test`, `npm run lint`.
- Release (`.github/workflows/release.yml`): tags and releases a version bump; see section 12.1.
- Deploy (`.github/workflows/deploy-pages.yml`): on pushes to `develop`, `npm ci`, `npm test`, then `npm run build` with `BASE_PATH=/game-item-tracker/` and publish `dist` to GitHub Pages. Vite's `base` comes from `BASE_PATH` (default `/`), so local builds still serve from the root. Refer to files in `public` through `import.meta.env.BASE_URL`, never with a leading `/`.
- PWA: `vite-plugin-pwa` with `registerType: "prompt"`; `PwaBadge.tsx` shows the update prompt. The toast takes its colors from the antd theme tokens and sits above dialogs (`z-index: 1100`), so *Reload* stays clickable while a dialog is open. *Reload* also reloads on `controllerchange` itself, because workbox-window reloads only when a service worker controlled the page when it loaded (not on a first visit). To test an update locally: `npm run build`, `npm run preview`, open the page, rebuild with any change in `public/`, then reload the page or call `registration.update()`. The manifest scope and start URL follow `base`.
- App icon: `public/app-icon.png` (512 px, "List items" by Mehwish, Flaticon; attribution required and shown in the About popup and README). Change it by replacing that file and running `npm run generate-pwa-assets`.
- Git workflow (from `AGENTS.md`): never commit to `develop`; branch `feature/<name>` or `fix/<name>` from an up-to-date `develop`; open a PR into `develop`; run lint, `npx tsc -b` and tests first.
- Code style (Biome): 4-space indent, 120 columns, double quotes, `asNeeded` arrow parentheses, block statements required, `import type` for types, `export { … }` at the end of the file, **PascalCase file names**.
- TypeScript is strict with `noUnusedLocals`/`noUnusedParameters`; imports use explicit `.ts`/`.tsx` extensions.
- Comments: a JSDoc line on exported functions and non-obvious types.

### 12.1 Versioning and releases

The app follows [Semantic Versioning 2.0.0](https://semver.org): the version is `MAJOR.MINOR.PATCH`. Bump **MAJOR**
for an incompatible change (for example a template or save format that older versions cannot open or that needs
users to act), **MINOR** for a new backward-compatible feature, and **PATCH** for a backward-compatible bug fix.
While the major version is `0`, a breaking change bumps MINOR instead. Changes that only touch docs, tests or
tooling need no bump. The single source of truth is `version` in `package.json`; change it with
`npm version <major|minor|patch> --no-git-tag-version` so `package-lock.json` follows. The app reads it through
`src/Utilities/Version.ts` (shown in the About popup), and `Version.test.ts` fails if it is not valid SemVer.
The app version is unrelated to template versions and `schemaVersion` (section 4).

- Release (`.github/workflows/release.yml`): on pushes to `develop` (a merged PR), reads the version and, if no
  `v<version>` tag exists yet, creates the tag on the merged commit and a GitHub release with notes generated
  from the merged pull requests. A version with a pre-release part (`1.0.0-beta.1`) becomes a pre-release. A
  push without a version bump does nothing; a version lower than the latest release fails the job.

## 13. Invariants

Code changes must keep these true. Most are enforced by `validateTemplate` or tests.

1. A save stores only user data. Never copy template fields (names, images, counter definitions) into a save.
2. Item ids, counter keys, variant keys and category ids are stable. Never reuse an id for a different thing; renaming changes only labels.
3. Computed counters are not stored and sum only manual counters.
4. At most one counter has each role (`owned`, `target`, `planned`).
5. Items without variants use variant key `"_"` in `counts` and `obtained`.
6. A unique variant has no stored counts; its value comes from `obtained`.
7. Domain functions are pure and immutable. State updates create new references (autosave depends on it).
8. Upgrades never lose user data unless `discardHidden` is chosen (and confirmed in the UI). Items deleted from the template are never dropped by an upgrade; only the user removes them.
9. Imports are decided by the `format` field and validated with Zod before storage.
10. Stored images are ≤ 128 × 128 px and ≤ 64 KB, keyed by content hash.
11. The repository holds software only. No generated templates, saves or game data (the user-manual screenshots are the documented exception).
12. A change to a file format bumps `schemaVersion` and adds a migration on import.
13. Exchange lists are never stored (not in IndexedDB, files or localStorage); they live in `App` state only.
14. Every UI text goes through i18next and exists in every language. The program starts in English unless the user chose another language in the settings. Domain, Files and Images code stays free of i18next and reports user-facing problems as coded messages.

## 14. How-to recipes

### Add a field to template items

1. Add it to `templateItemSchema` in `TemplateSchema.ts` (optional, for backward compatibility).
2. Handle it where items are created and edited: `newItemDraft` and the form in `TemplateItemDrawer.tsx`, and `PaliaParsers.ts` if samples use it.
3. Add consistency checks to `validateTemplate` and clean references in `TemplateEdits.ts` delete functions.
4. Show it in `ItemCard.tsx` and/or `SaveItemDrawer.tsx`.
5. Add tests (`Validation.test.ts`, `TemplateEdits.test.ts`, a component test if visible).

### Add a field to save items

1. Add it to `saveItemSchema` (optional).
2. Update `createSaveItem`, `hasUserData` and `upgradeSave` (keep or discard rules).
3. Add domain helpers next to `setObtained` / `setCounterValue`; use them through `updateItem` in `InventoryEditor.tsx`.
4. Consider search (`buildSearchEntries`), filters and sorting in `Browse.ts`.

### Add a sort or filter

1. Add the key to `getSortOptions` and its value to `getSortValue`, or the filter to `BrowseFilters` and `browseItems`.
2. Add the control in `ItemBrowser.tsx` (and count it in `countActiveFilters`).
3. Add cases to `Browse.test.ts`.

### Change the counter model (e.g. formulas)

Change `CounterDef` in the schema, `getCounterValue` (and `getManualValue`, which applies counter profiles), `validateTemplate` (cycles, unknown keys), `CountersEditor.tsx` and its formula text, then `Counters.test.ts`. Consider `schemaVersion`.

### Change a file format incompatibly

Bump `templateSchemaVersion` or `saveSchemaVersion`, accept the old version in `parseFileText` and migrate it to the new shape before Zod validation, and add tests with an old-format fixture.

### Add or change a UI text

1. Add the key to `Locales/En.ts` under the screen's group (or `common`), then the same key to `Locales/Fi.ts` (`tsc` reports it if you forget).
2. Use it with `const { t } = useTranslation();` and `t("group.key", { value })`. For counts, add `key_one` / `key_other` and pass `count`.
3. A message from Domain/Files/Images code: add the English template to that module's message table, return it with `createMessage` or throw `LocalizedError`, add the Finnish text under `messages`, and show it with `translateMessage` / `translateError`.

### Update the user manual screenshots

```bash
npm run screenshots
```

`scripts/CaptureScreenshots.ts` starts the Vite dev server through its API and launches headless Chrome or Edge with a throwaway profile. It drives the app through the Chrome DevTools protocol at 1400 × 860:

1. Installs the Palia *Fish* and *Plushies* templates from the online catalog, found by name (the catalog lists more templates, in name order).
2. Creates the "My Palia Fish" save and writes sample amounts and a note. It writes them through `/src/Storage/Database.ts`, which the dev server serves to the page.
3. Captures every screenshot the manual uses, `01-…` to `32-…` (`31-exchange-image.png` is the generated exchange PNG itself, read from the panel's preview; `32-import-amounts.png` gives the hidden file input a sample amount file built in the page). Dialogs, item cards and the save drawer are cropped to the element.

It needs a network connection. When the browser is not found, set `CHROME_PATH` or pass `--chrome <path>`. Other options are `--out <dir>`, `--port <debugging port>` and `--image <file>` (the sample image for the image dialog; default `public/app-icon.png`).

- **Adding a screenshot**: add the steps and a `shot("NN-name.png")` call to `capture()`, then reference the file in `USER_MANUAL.md`.
- **Selectors**: the script finds elements by visible English text, `aria-label`s and antd class names, and it resets the UI language to English. A renamed label or a changed antd structure makes a step time out with the name of what it was waiting for.
- **Reviewing**: look at the changed images before committing. `13-library-with-save.png` always changes because it shows the save's time.

### Add a language

1. Create `Locales/<Code>.ts` typed as `Translation` with every key translated.
2. Add it to `languages` and `resources` in `I18n.ts`.
3. Map it to the antd locale in `AntdThemeContext.tsx`.
4. Extend `Localization.test.tsx` to compare its keys and placeholders with English.

### Change the IndexedDB layout

Bump the `openDB` version in `Database.ts`, add the upgrade step (use `oldVersion`), and extend `Storage.test.ts`.

## 15. Design history

The original request (session "Game item tracker with templates", PR #1):

- Two sections: **templates** (categories, items with images, names, descriptions, read-only numeric attributes, tags, amount counters, versioned for game updates) and **user saves** (editable amounts, tags and notes, populated from a template).
- Separate editors for templates and saves; JSON files with recognizable extensions that are still JSON; browser storage so closing the app loses nothing.
- One fuzzy search field over tags, names, descriptions and notes (Fuse.js); sorting by numeric fields; category selection and a scrollable card view in both editors.
- 10 to 10,000 items; image size limits or resizing.
- Saves and templates live outside the repository; Palia *Fish* and *Plushies* wiki pages as sample templates; tests.

Decisions made while planning (see [PLAN.md](PLAN.md)):

- Counters are defined by each template instead of being fixed, so games without "placed" items work. A *Total* is a computed sum of chosen counters; a new template starts with no counters.
- Fish stars are modeled as **variants** instead of duplicate items, with counters limitable to variants (*Placed* only for starred).
- One template per save; 128 px WebP images added by file, drag and drop or paste and resized only after the user accepts; fish grouped by location; samples generated outside the repository.

Later changes:

- PR #2, "Unique items": items or variants that are obtained rather than counted (starred Ancient Cloudminnow); `AGENTS.md` added.
- PR #3: user manual. PR #4: fix for the visible file input in the item drawer. PR #5: this manual.
- Template upgrade safety: items deleted from a template are always kept in the save as orphans (`orphan.removedIn` records the version), shown in a warning banner and removed only by the user with a confirmation. The upgrade dialog warns about removed counters and variants with affected item counts and confirms before discarding their values.
- Online templates: the template repository publishes a validated catalog to GitHub Pages from CI, and *Library → Online templates* installs and updates templates from it, so players never need GitHub.
- Exchange list: Give / Need toggles on item cards and quick fill create an in-memory list per save, which is drawn as a PNG of 100 × 100 tiles to copy into chat apps or save (section 9.1).
- Counter profiles: per-category or per-item overrides that hide, turn off, fix or cap counters, first used by the Palia stickers sample (Default stickers without counters; Premium and Other stickers owned once).
- Localization: i18next with English and Finnish, chosen in a new Settings dialog and always defaulting to English. Domain messages became coded (`LocalizedMessage`) so the UI can translate them without making the domain depend on i18next.
- Hidden items: the user hides items in a save; they move to a virtual *Hidden* category and return to their own category when unhidden (section 5.11).
- Amount import: counters of a save set from a JSON array of `{ name, …numbers }` objects, with a dialog that maps number fields to counters (section 5.12, [AMOUNT_IMPORT.md](AMOUNT_IMPORT.md)).

## 16. Known limitations

- Computed counters only support sums.
- Drag and drop accepts files only; images dragged as URLs from other sites are not fetched (CORS).
- The clipboard *Paste* button needs the async Clipboard API (Chromium); Ctrl+V works everywhere.
- The File System Access save dialog is Chromium-only; other browsers download the file.
- Data lives in one browser profile. Moving it requires export and import.
- Open questions from the plan that are still undecided: one Target per fish instead of per variant (Q7), and Vault of the Waves fish in the sample (Q8).
