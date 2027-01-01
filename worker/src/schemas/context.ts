import { EXPLANATION_STYLES } from "@look-understand/shared";
import { z } from "zod";

const languageCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(20)
  .regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/);

const localDateTimeSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/);

const optionalShortText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : undefined));

/** Validates the UserContext assembled by the frontend Context Builder. */
export const userContextSchema = z.object({
  targetLanguage: languageCodeSchema,
  location: z.object({
    country: z.string().trim().min(1).max(80),
    region: z.string().trim().max(80).default(""),
    city: optionalShortText(80),
    source: z.enum(["gps", "manual"]),
  }),
  temporal: z.object({
    localDateTime: localDateTimeSchema,
    timezone: z.string().trim().min(1).max(80),
    season: optionalShortText(30),
  }),
  preferences: z
    .object({
      explanationStyle: z.enum(EXPLANATION_STYLES).default("normal"),
      culturalContext: z.boolean().default(true),
      dateTimeAwareness: z.boolean().default(true),
      seasonalContext: z.boolean().default(true),
      localEvents: z.boolean().default(true),
    })
    .default({
      explanationStyle: "normal",
      culturalContext: true,
      dateTimeAwareness: true,
      seasonalContext: true,
      localEvents: true,
    }),
});
