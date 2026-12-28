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
  rejected?: boolean;
  deliverable: boolean;
}
export interface MissingInformation extends ExtractedRequirement {
  classification: "missing";
  evidence?: never;
}
export interface ClarificationQuestion {
  id: string;
  requirementId: string;
  prompt: string;
  priority: "high" | "medium" | "low";
}
export interface ClarificationAnswer {
  questionId: string;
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
export interface AnalysisResult {
  request: ProjectRequest;
  requirements: ExtractedRequirement[];
  questions: ClarificationQuestion[];
  answers: ClarificationAnswer[];
}
