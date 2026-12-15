import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import { VIEWER_HELP_SECTION_IDS } from "./scripts/shader-ide/docs/help-doc-types";

// IDE help docs: `en/` is the source set, other locale folders hold
// translations of the same file names (missing ones fall back to English).
const ideHelpDocs = defineCollection({
  loader: glob({
    base: "./src/scripts/shader-ide/docs/content",
    pattern: "*/*.md",
  }),
  schema: z.object({
    title: z.string().min(1),
    summary: z.string().min(1),
    section: z.enum(VIEWER_HELP_SECTION_IDS),
    order: z.number().int().nonnegative(),
    updated: z.coerce.date().optional(),
    aliases: z.array(z.string().min(1)).optional(),
  }),
});

export const collections = {
  ideHelpDocs,
};
