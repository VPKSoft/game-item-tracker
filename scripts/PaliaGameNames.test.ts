import { describe, expect, it } from "vitest";
import { createTemplate } from "../src/Domain/CreateSave.ts";
import type { Template } from "../src/Schemas/TemplateSchema.ts";
import { addGameNames, paliaGameNames } from "./PaliaGameNames.ts";

const template = (): Template => ({
    ...createTemplate("Plushies", "Palia"),
    categories: [{ id: "all", name: "All", order: 0 }],
    items: [
        { id: "snowman", categoryId: "all", name: "Snowman Plush", description: "", attributes: {}, tags: [] },
        { id: "sernuk", categoryId: "all", name: "Sernuk Plush", description: "", attributes: {}, tags: [] },
        {
            id: "highlands",
            categoryId: "all",
            name: "Highlands Sernuk Plush",
            aliases: ["Highland Sernuk Plush"],
            description: "",
            attributes: {},
            tags: [],
        },
    ],
});

describe("Palia in-game names", () => {
    it("adds the in-game names of items named after their wiki page as aliases", () => {
        const items = addGameNames(template()).items;
        expect(items[0].aliases).toEqual(["Festive Snowman Plush"]);
        expect(items[1].aliases).toBeUndefined();
        expect(items[2].aliases).toEqual(["Highland Sernuk Plush"]);
    });

    it("maps the renamed items reported by palia_storage_viewer", () => {
        expect(paliaGameNames["Team Frog Tint"]).toEqual(["Team Frog"]);
        expect(paliaGameNames["Umbral Beadboard"]).toEqual(["Umbral Beadboard Wallpaper"]);
        expect(Object.keys(paliaGameNames)).toHaveLength(15);
    });
});
