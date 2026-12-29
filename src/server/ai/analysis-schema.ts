import { z } from "zod";
import type { AnalysisResult } from "@/lib/models";

export const MAX_REQUEST_LENGTH = 10_000;
export const MAX_REQUEST_BYTES = 64 * 1024;

export const requirementCategorySchema = z.enum([
  "deliverable",
  "feature",
  "integration",
  "design",
  "constraint",
  "budget",
  "deadline",
  "milestone",
  "responsibility",
  "dependency",
  "objective",
  "target_user",
  "scope",
  "other",
]);

const prioritySchema = z.enum(["high", "medium", "low"]);

// Tolerate minor omissions/coercions from the json_object fallback without
// changing the strict schema sent to Groq.
const providerText = z.string().catch("");
const providerList = z.array(z.string()).catch([]);
const providerCategory = requirementCategorySchema.catch("other");
const providerPriority = prioritySchema.catch("medium");
const providerOccurrence = z
  .number()
  .int()
  .positive()
  .nullable()
  .catch(null);

export const providerAnalysisSchema = z.object({
  projectTitle: providerText,
  summary: providerText,
  confirmedRequirements: z
    .array(
      z.object({
        id: providerText,
        category: providerCategory,
        description: providerText,
        sourceQuote: providerText,
        sourceOccurrence: providerOccurrence,
      }),
    )
    .catch([]),
  unclearRequirements: z
    .array(
      z.object({
        id: providerText,
        category: providerCategory,
        description: providerText,
        sourceQuote: providerText,
        sourceOccurrence: providerOccurrence,
        reason: providerText,
      }),
    )
    .catch([]),
  missingInformation: z
    .array(
      z.object({
        id: providerText,
        category: providerCategory,
        description: providerText,
        impact: providerText,
      }),
    )
    .catch([]),
  clarificationQuestions: z
    .array(
      z.object({
        id: providerText,
        question: providerText,
        priority: providerPriority,
        relatedRequirementId: providerText,
        options: providerList,
        reason: providerText,
      }),
    )
    .catch([]),
  contradictions: z
    .array(
      z.object({
        id: providerText,
        description: providerText,
        sourceQuotes: providerList,
        reason: providerText,
      }),
    )
    .catch([]),
  exclusions: z
    .array(
      z.object({
        id: providerText,
        description: providerText,
        sourceQuote: providerText,
        sourceOccurrence: providerOccurrence,
      }),
    )
    .catch([]),
});

export type ProviderAnalysis = z.infer<typeof providerAnalysisSchema>;

const providerSchema = z.toJSONSchema(providerAnalysisSchema) as Record<
  string,
  unknown
>;
delete providerSchema.$schema;
export const providerAnalysisJsonSchema = providerSchema;

export const analyzeRequestSchema = z.object({ request: z.string() }).strict();

const evidenceSchema = z.object({
  quote: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const analysisResultSchema = z.object({
  request: z.object({
    id: z.string(),
    title: z.string(),
    text: z.string(),
  }),
  summary: z.string().optional(),
  requirements: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      classification: z.enum(["confirmed", "unclear", "missing"]),
      evidence: evidenceSchema.optional(),
      conflict: z.boolean().optional(),
      negativeOptions: z.array(z.string()).optional(),
      references: z.array(evidenceSchema).optional(),
      rejected: z.boolean().optional(),
      deliverable: z.boolean(),
      category: requirementCategorySchema.optional(),
      reason: z.string().optional(),
      impact: z.string().optional(),
    }),
  ),
  questions: z.array(
    z.object({
      id: z.string(),
      requirementId: z.string(),
      prompt: z.string(),
      options: z.array(z.string()).optional(),
      reason: z.string().optional(),
      priority: prioritySchema,
    }),
  ),
  answers: z.array(
    z.object({
      questionId: z.string(),
      text: z.string(),
    }),
  ),
  exclusions: z
    .array(
      z.object({
        id: z.string(),
        description: z.string(),
        evidence: evidenceSchema.optional(),
      }),
    )
    .optional(),
  contradictions: z
    .array(
      z.object({
        id: z.string(),
        description: z.string(),
        evidence: z.array(evidenceSchema).optional(),
      }),
    )
    .optional(),
}) satisfies z.ZodType<AnalysisResult>;
