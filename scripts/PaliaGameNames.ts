import type { Template } from "../src/Schemas/TemplateSchema.ts";

/**
 * The in-game names of Palia items whose wiki page has another name, by wiki page name. The templates use the wiki
 * names, and the builder adds these as item aliases, so amounts exported by tools that read the game's own names
 * (such as palia_storage_viewer) still match the items. Update the list when such a tool reports names that match
 * nothing although the item is in a template.
 */
const paliaGameNames: Record<string, string[]> = {
    "Decorative Umbraan Fence": ["Umbraan Decorative Fence"],
    "Curved Umbraan Fence": ["Umbraan Curved Fence"],
    "Single Umbraan Fence": ["Umbraan Single Fence"],
    "Double Umbraan Fence": ["Umbraan Double Fence"],
    "Petite Umbraan Platform": ["Umbraan Petite Platform"],
    "Aristocrat's Mini Artwork": ["Aristocrat's Mini Art"],
    "Aristocrat's Big Artwork": ["Aristocrat's Big Art"],
    "Bellflower Bathtub": ["Bellflowers Bathtub"],
    "Snowman Plush": ["Festive Snowman Plush"],
    "Highlands Sernuk Plush": ["Highland Sernuk Plush"],
    "Jadium Storage Chest": ["Jadium Storage"],
    "Team Frog Tint": ["Team Frog"],
    "Team Crab Tint": ["Team Crab"],
    "Royal Arrow": ["Royal Arrows"],
    "Umbral Beadboard": ["Umbral Beadboard Wallpaper"],
};

/** Adds the in-game names of {@link paliaGameNames} to the items named after their wiki page, as aliases. */
const addGameNames = (template: Template, gameNames = paliaGameNames): Template => ({
    ...template,
    items: template.items.map(item => {
        const names = gameNames[item.name]?.filter(name => name !== item.name && !item.aliases?.includes(name));
        return names?.length ? { ...item, aliases: [...(item.aliases ?? []), ...names] } : item;
    }),
});

export { addGameNames, paliaGameNames };
