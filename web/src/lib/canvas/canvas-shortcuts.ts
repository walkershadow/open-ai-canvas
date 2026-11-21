import { translate as translateStudio } from "@/i18n";
export type CanvasShortcutCategoryId = "common" | "navigation" | "selection" | "editing";

export type CanvasShortcutCategory = {
    id: CanvasShortcutCategoryId;
    label: string;
    description: string;
};

export type CanvasShortcutItem = {
    id: string;
    category: CanvasShortcutCategoryId;
    title: string;
    description: string;
    keys: string[][];
    keywords?: string[];
};

export const CANVAS_MODIFIER_KEY = "Ctrl / Cmd";

export const CANVAS_SHORTCUT_CATEGORIES: CanvasShortcutCategory[] = [
    { id: "common", label: translateStudio("studioCopy.s4563c57b5143"), description: translateStudio("studioCopy.s9aa67ef49746") },
    { id: "navigation", label: translateStudio("studioCopy.sec5a7561aefe"), description: translateStudio("studioCopy.seb5307db89a5") },
    { id: "selection", label: translateStudio("studioCopy.sceed18c5cdc3"), description: translateStudio("studioCopy.s849b68003112") },
    { id: "editing", label: translateStudio("studioCopy.sd8a82071b87e"), description: translateStudio("studioCopy.s4c8054a838d9") },
];

export const CANVAS_SHORTCUTS: CanvasShortcutItem[] = [
    {
        id: "search",
        category: "common",
        title: translateStudio("studioCopy.s6e4dc6c8fb1b"),
        description: translateStudio("studioCopy.se99bee2208ef"),
        keys: [[CANVAS_MODIFIER_KEY, "F"]],
        keywords: [translateStudio("studioCopy.s3003318e729a"), translateStudio("studioCopy.s49726f09c812"), "find", "search"],
    },
    {
        id: "shortcuts",
        category: "common",
        title: translateStudio("studioCopy.s0133163a79c6"),
        description: translateStudio("studioCopy.sf8a0f7336d54"),
        keys: [["?"]],
        keywords: [translateStudio("studioCopy.sa57cfcb8428d"), translateStudio("studioCopy.s4262c45dc797"), "help"],
    },
    {
        id: "agent",
        category: "common",
        title: translateStudio("studioCopy.scdfb50036a65"),
        description: translateStudio("studioCopy.s95376793dd53"),
        keys: [[CANVAS_MODIFIER_KEY, "J"]],
        keywords: [translateStudio("studioCopy.se5ce5f6da7bd"), "AI", translateStudio("studioCopy.s6bf6d3f3d626"), "agent"],
    },
    {
        id: "save",
        category: "common",
        title: translateStudio("studioCopy.s10ccb277317e"),
        description: translateStudio("studioCopy.s78996ac5bd30"),
        keys: [[CANVAS_MODIFIER_KEY, "S"]],
        keywords: [translateStudio("studioCopy.sa3434acddb75"), "save"],
    },
    {
        id: "focus",
        category: "common",
        title: translateStudio("studioCopy.s27b33ffb64aa"),
        description: translateStudio("studioCopy.s4d3274037ee0"),
        keys: [["Shift", CANVAS_MODIFIER_KEY, "F"]],
        keywords: [translateStudio("studioCopy.s566c0536856a"), translateStudio("studioCopy.s22ea3f47fee8"), "focus"],
    },
    {
        id: "pan",
        category: "navigation",
        title: translateStudio("studioCopy.s6c0a1c8fce40"),
        description: translateStudio("studioCopy.s0019876f80ae"),
        keys: [[translateStudio("studioCopy.s2da79095c4a2")], ["Space", translateStudio("studioCopy.s415e900dedb0")], [translateStudio("studioCopy.s9544ba0288a5")]],
        keywords: [translateStudio("studioCopy.sfc6bb436b8ca"), translateStudio("studioCopy.s3906276fd1bd"), translateStudio("studioCopy.se0f7482935a7"), "pan"],
    },
    {
        id: "zoom-wheel",
        category: "navigation",
        title: translateStudio("studioCopy.s03f64bc1d3dc"),
        description: translateStudio("studioCopy.s86128518ee9a"),
        keys: [[translateStudio("studioCopy.sb2e538a7903b")]],
        keywords: [translateStudio("studioCopy.s80f8fbcfa011"), translateStudio("studioCopy.s290f68030501"), "zoom"],
    },
    {
        id: "resize-selected-image",
        category: "navigation",
        title: translateStudio("studioCopy.s9372636b405f"),
        description: translateStudio("studioCopy.s594a61178486"),
        keys: [["Ctrl", translateStudio("studioCopy.sb2e538a7903b")]],
        keywords: [translateStudio("studioCopy.sd24c10d37db0"), translateStudio("studioCopy.s2410d860f093"), translateStudio("studioCopy.s50db7447b966"), translateStudio("studioCopy.s82a59f3d1c16")],
    },
    {
        id: "zoom-controls",
        category: "navigation",
        title: translateStudio("studioCopy.saa822b318def"),
        description: translateStudio("studioCopy.s526364686a74"),
        keys: [[translateStudio("studioCopy.sc89c547b40bd")]],
        keywords: [translateStudio("studioCopy.s82a59f3d1c16"), "zoom"],
    },
    {
        id: "zoom-steps",
        category: "navigation",
        title: translateStudio("studioCopy.s26abaa913571"),
        description: translateStudio("studioCopy.s7c0f5a4091ca"),
        keys: [
            [CANVAS_MODIFIER_KEY, "+"],
            [CANVAS_MODIFIER_KEY, "-"],
        ],
        keywords: [translateStudio("studioCopy.s80f8fbcfa011"), translateStudio("studioCopy.s290f68030501"), "zoom"],
    },
    {
        id: "zoom-presets",
        category: "navigation",
        title: translateStudio("studioCopy.s7f5ee13cf5b7"),
        description: translateStudio("studioCopy.s2dcbc4e13129"),
        keys: [
            [CANVAS_MODIFIER_KEY, "0"],
            [CANVAS_MODIFIER_KEY, "1"],
            [CANVAS_MODIFIER_KEY, "2"],
            [CANVAS_MODIFIER_KEY, "3"],
        ],
        keywords: ["100%", translateStudio("studioCopy.s53c9aca4b68c"), translateStudio("studioCopy.s4cc3885c182e"), translateStudio("studioCopy.sb762aec769a3"), "fit"],
    },
    {
        id: "box-select",
        category: "selection",
        title: translateStudio("studioCopy.s42ecd8e0f65b"),
        description: translateStudio("studioCopy.s7935c1e06c7a"),
        keys: [[translateStudio("studioCopy.s4a8504959a66")], ["Shift", translateStudio("studioCopy.s0c6b22a75af1")], [CANVAS_MODIFIER_KEY, translateStudio("studioCopy.s0c6b22a75af1")], ["Alt", translateStudio("studioCopy.s0c6b22a75af1")]],
        keywords: [translateStudio("studioCopy.s461e085d5ca2"), translateStudio("studioCopy.sae72b532f4b8"), "selection"],
    },
    {
        id: "box-select-tool",
        category: "selection",
        title: translateStudio("studioCopy.s49ff075f701f"),
        description: translateStudio("studioCopy.s5fb83feca53f"),
        keys: [[translateStudio("studioCopy.s1d48993136c6"), translateStudio("studioCopy.s0c6b22a75af1")]],
        keywords: [translateStudio("studioCopy.s3166d8af51f1"), translateStudio("studioCopy.s461e085d5ca2"), "selection"],
    },
    {
        id: "add-selection",
        category: "selection",
        title: translateStudio("studioCopy.s809ae5777405"),
        description: translateStudio("studioCopy.s99d4d1427ad6"),
        keys: [
            ["Shift", translateStudio("studioCopy.sdc71485f8ee9")],
            [CANVAS_MODIFIER_KEY, translateStudio("studioCopy.sdc71485f8ee9")],
        ],
        keywords: [translateStudio("studioCopy.s461e085d5ca2"), translateStudio("studioCopy.s7a8a11ead507"), "selection"],
    },
    {
        id: "remove-selection",
        category: "selection",
        title: translateStudio("studioCopy.s656369b118f4"),
        description: translateStudio("studioCopy.s511465fc5a71"),
        keys: [["Alt", translateStudio("studioCopy.s961824992520")]],
        keywords: [translateStudio("studioCopy.s2cd0f3be8738"), translateStudio("studioCopy.sac83d3972fe9"), "selection"],
    },
    {
        id: "select-all",
        category: "selection",
        title: translateStudio("studioCopy.sa0d814f8040b"),
        description: translateStudio("studioCopy.s9b218e850106"),
        keys: [[CANVAS_MODIFIER_KEY, "A"]],
        keywords: [translateStudio("studioCopy.s5c55a67935af"), "select all"],
    },
    {
        id: "batch-connect",
        category: "selection",
        title: translateStudio("studioCopy.s175a22cadc65"),
        description: translateStudio("studioCopy.s836e5eb5804f"),
        keys: [["Alt", "L"]],
        keywords: [translateStudio("studioCopy.sfdc2e8ffaaa6"), translateStudio("studioCopy.sa5574109f020"), "link"],
    },
    {
        id: "copy",
        category: "editing",
        title: translateStudio("studioCopy.sf352dbc5b84e"),
        description: translateStudio("studioCopy.s884e76d72767"),
        keys: [[CANVAS_MODIFIER_KEY, "C"]],
        keywords: ["copy"],
    },
    {
        id: "paste",
        category: "editing",
        title: translateStudio("studioCopy.s62c7d497888a"),
        description: translateStudio("studioCopy.sf8025eacbae1"),
        keys: [[CANVAS_MODIFIER_KEY, "V"]],
        keywords: [translateStudio("studioCopy.s8c10e2c1728d"), "paste"],
    },
    {
        id: "delete",
        category: "editing",
        title: translateStudio("studioCopy.se4996bacdd55"),
        description: translateStudio("studioCopy.s516d39a47bdd"),
        keys: [["Delete"], ["Backspace"]],
        keywords: [translateStudio("studioCopy.s6135d4159e89"), "delete"],
    },
    {
        id: "undo",
        category: "editing",
        title: translateStudio("studioCopy.s926a50b98ece"),
        description: translateStudio("studioCopy.s10244acce3bd"),
        keys: [[CANVAS_MODIFIER_KEY, "Z"]],
        keywords: ["undo"],
    },
    {
        id: "redo",
        category: "editing",
        title: translateStudio("studioCopy.s03717b6f1070"),
        description: translateStudio("studioCopy.s237a5ebe2482"),
        keys: [
            [CANVAS_MODIFIER_KEY, "Shift", "Z"],
            [CANVAS_MODIFIER_KEY, "Y"],
        ],
        keywords: [translateStudio("studioCopy.se0534b8a4e46"), "redo"],
    },
    {
        id: "escape",
        category: "editing",
        title: translateStudio("studioCopy.s26fd15b18759"),
        description: translateStudio("studioCopy.s576a2172e171"),
        keys: [["Esc"]],
        keywords: [translateStudio("studioCopy.s3fd47edce45b"), translateStudio("studioCopy.s498e1d59b4d7"), "cancel"],
    },
    {
        id: "import-media",
        category: "editing",
        title: translateStudio("studioCopy.s34299f8cc5e3"),
        description: translateStudio("studioCopy.sc81ee79fa41c"),
        keys: [[translateStudio("studioCopy.s92615456a95a")]],
        keywords: [translateStudio("studioCopy.s9e07e3c0532d"), translateStudio("studioCopy.s39932f24fe11"), translateStudio("studioCopy.sd24c10d37db0"), translateStudio("studioCopy.sc20f7618d330"), translateStudio("studioCopy.s296c632ec857"), "upload"],
    },
];

export function filterCanvasShortcuts(query: string, category?: CanvasShortcutCategoryId | "all") {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const terms = normalizedQuery.split(/\s+/).filter(Boolean);

    return CANVAS_SHORTCUTS.filter((shortcut) => {
        if (category && category !== "all" && shortcut.category !== category) return false;
        if (!terms.length) return true;

        const categoryLabel = CANVAS_SHORTCUT_CATEGORIES.find((entry) => entry.id === shortcut.category)?.label || "";
        const searchableText = [shortcut.title, shortcut.description, categoryLabel, shortcut.keys.flat().join(" "), ...(shortcut.keywords || [])].join(" ").toLocaleLowerCase();
        return terms.every((term) => searchableText.includes(term));
    });
}
