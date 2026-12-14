# Game Item Tracker
A [PWA](https://en.wikipedia.org/wiki/Progressive_web_app) for tracking game items.

**Use it online:** https://vpksoft.github.io/game-item-tracker/ — open it in a browser, or install it as an app from the browser's address bar or menu (*Install app* / *Add to Home Screen*). It works offline after the first visit.

Built with React, Vite, Ant Design and `vite-plugin-pwa`.

See the [user manual](docs/USER_MANUAL.md) for how to use the app and the [technical manual](docs/TECHNICAL_MANUAL.md) for how it is built.

## Concepts
- **Template** (`*.gitemplate.json`): the items of a game, or part of one. A template holds categories, items with images, names and descriptions, numeric attributes (e.g. rarity), predefined tags, **counters** and **variants**. It has a version and is edited in the *Templates* view.
  - Counters are defined per template. A *manual* counter is edited by the user (e.g. Inventory, Placed). A *computed* counter is the sum of chosen manual counters (e.g. Total = Inventory + Placed). One counter can have the *owned* role and one the *target* role. That pair enables the progress bars and the "missing" sort and filter.
  - Variants split an item's amounts into rows, e.g. normal and ★ starred fish. A counter can be limited to some variants, e.g. Placed only for starred fish.
- **Save** (`*.gisave.json`): one user's data for one template: counter values, notes, removed template tags and custom tags. It is edited in the *Inventory* view. When a newer version of its template is imported, the save can be upgraded without losing data.

Both are plain JSON with a `format` field (`game-item-tracker/template` or `game-item-tracker/save`). Everything is stored in the browser (IndexedDB) and saved automatically. Use *Export* to keep a file copy. A save can be exported with its template embedded, to move it to another device.

Images are added by file open, drag and drop, or paste (Ctrl+V). They are resized to at most 128×128 px WebP when you accept them in the preview.

The program is available in English and Finnish. It starts in English; the language can be changed in the settings (⚙ in the toolbar).

## Development
```bash
npm install
npm run dev
```

- `npm run build`: type-check and build into `dist`
- `npm test`: run the unit and component tests (Vitest); `npm run test:watch` to watch
- `npm run lint`: run Biome lint, format and check
- `npm run generate-pwa-assets`: regenerate the PWA icons from `public/app-icon.png`

Every push to `develop` is built and published to GitHub Pages by `.github/workflows/deploy-pages.yml`.

## Credits
App icon: [List items](https://www.flaticon.com/free-icon/list-items_8161879) by Mehwish from [Flaticon](https://www.flaticon.com) (Flaticon license, attribution required).

## Sample templates (Palia)
```bash
npm run build-samples -- --out ../game-item-tracker-data --version 1.0.0
```

This builds `palia-fish.gitemplate.json`, `palia-plushies.gitemplate.json`, `palia-potato-pods.gitemplate.json`, `palia-bugs.gitemplate.json`, `palia-maji-market.gitemplate.json`, `palia-stickers.gitemplate.json`, `palia-zekis-prize-wheel.gitemplate.json`, `palia-guild-store-exclusives.gitemplate.json`, `palia-zekis-wondrous-machine.gitemplate.json`, `palia-bundles.gitemplate.json`, `palia-royal-highlands-artifacts-bundle.gitemplate.json`, `palia-elderwoods-artifacts-bundle.gitemplate.json`, `palia-tints.gitemplate.json`, `palia-food-recipes.gitemplate.json`, `palia-wallpapers.gitemplate.json`, `palia-floors.gitemplate.json`, `palia-roofing.gitemplate.json`, `palia-food-recipe-items.gitemplate.json` and `palia-nameplates.gitemplate.json` from the [Palia Wiki](https://paliawiki.org) (CC BY-SA 4.0; game assets © Singularity 6). Fish are grouped by location and have Normal and ★ Starred variants. Plushies are grouped by how they are obtained, Potato Pods by set. Bugs are grouped by behavior and have the same variants as fish. Maji Market items are grouped by shop; their names come from [paliatracker.com](https://www.paliatracker.com/maji-market). Stickers are grouped by series, Zeki's Prize Wheel prizes by prize bag, and the guild store exclusives (items that only a skill guild sells, for guild medals) by guild, Zeki's Wondrous Machine prizes by type, the vault bundle items by vault and bundle, with the amount each bundle needs as a read-only target, the Royal Highlands and Elderwoods artifact pieces (one template each) by collection and artifact, and the tints and food recipes with their ingredients as materials, so a save's materials list shows what to gather for the tints and dishes to craft, the wallpapers, floors, roofing and nameplates by where they come from, each with an Obtained checkbox, and the food recipe ingredients (with *Any Mushroom* listed as the specific mushrooms) as Common (needed by several recipes) and Special (needed by one) items with Normal and ★ Starred amounts (Normal only for ingredients without a starred quality, such as Flour) and their Total. A full build reads about 500 wiki pages and takes several minutes. The output defaults to `../game-item-tracker-data`, outside this repository. Templates and saves are data, not part of the software, so they are not committed. Import the files in the *Library* view.

Pass `--no-images` to skip the image downloads. The template ids are fixed, so a regenerated template with a higher `--version` can be imported as an upgrade for existing saves.
