export type Classification = "confirmed" | "unclear" | "missing";
export interface ProjectRequest {
  id: string;
  title: string;
  text: string;
}
export interface SourceEvidence {
  quote: string;
  start: number;
  end: number;
}
export interface ExtractedRequirement {
  id: string;
  description: string;
  classification: Classification;
  evidence?: SourceEvidence;
  conflict?: boolean;
  dependsOn?: string[];
  blockedBy?: string;
  deferred?: boolean;
  pendingDescription?: string;
  reviewNote?: string;
  negativeOptions?: string[];
  references?: SourceEvidence[];
  excluded?: boolean;
  manual?: boolean;
  generatedWording?: string;
  checklistWording?: string;
  rejected?: boolean;
  deliverable: boolean;
  category?: string;
  reason?: string;
  impact?: string;
}
export interface MissingInformation extends ExtractedRequirement {
  classification: "missing";
  evidence?: never;
}
export const decisionTypes = [
  "feature",
  "budget_confirmation",
  "deadline_confirmation",
  "responsibility_confirmation",
  "single_choice",
  "multiple_choice",
  "budget",
  "date",
  "numeric",
  "free_text",
  "responsibility",
] as const;
export type DecisionType = (typeof decisionTypes)[number];
export type DecisionState =
  "confirmed" | "excluded" | "deferred" | "pending" | "needs_review";
export interface ClarificationQuestion {
  type?: DecisionType;
  subject?: string;
  requirementTemplate?: string;
  checklistTemplate?: string;
  id: string;
  requirementId: string;
  prompt: string;
  options?: string[];
  reason?: string;
  priority: "high" | "medium" | "low";
}
export interface ClarificationAnswer {
  questionId: string;
  state?: DecisionState;
  mode?: string;
  statement?: string;
  checklist?: string;
  history?: { text: string; mode?: string }[];
  excluded?: boolean;
  pending?: boolean;
  text: string;
}
export interface Deliverable {
  id: string;
  description: string;
  done: boolean;
}
export interface ProjectBrief {
  title: string;
  items: { id: string; description: string }[];
}
export interface AnalysisExclusion {
  id: string;
  description: string;
  evidence?: SourceEvidence;
}
export interface AnalysisContradiction {
  id: string;
  description: string;
  evidence?: SourceEvidence[];
}
export interface AnalysisResult {
  request: ProjectRequest;
  summary?: string;
  requirements: ExtractedRequirement[];
  questions: ClarificationQuestion[];
  answers: ClarificationAnswer[];
  exclusions?: AnalysisExclusion[];
  contradictions?: AnalysisContradiction[];
}
