import { z } from "zod";

export const tailorRequestSchema = z.object({
  resumeText: z
    .string()
    .min(200, "Resume text seems too short. Paste full content.")
    .max(20000, "Resume too long (20k chars)."),
  jobDescription: z
    .string()
    .min(100, "Job description seems too short.")
    .max(15000, "JD too long (15k chars)."),
});
export type TailorRequest = z.infer<typeof tailorRequestSchema>;

export const tailorResponseSchema = z.object({
  atsScore: z.number().min(0).max(100),
  missingKeywords: z.array(z.string()).max(100),
  improvedBullets: z.array(z.string()).max(50),
  coverLetterDraft: z.string().min(50),
});
export type TailorResponse = z.infer<typeof tailorResponseSchema>;
