import { examples } from "@/fixtures/examples";
import type {
  AnalysisResult,
  Deliverable,
  ProjectBrief,
  ProjectRequest,
} from "./models";

export interface AnalysisService {
  analyse(text: string): Promise<AnalysisResult>;
}
export const demoService: AnalysisService = {
  async analyse(text) {
    const example = examples.find(
      ({ request }) => request.text === text.trim(),
    );
    if (!example)
      throw new Error(
        "Custom requests need live analysis in Phase 2. Choose a local example to explore the review workflow.",
      );
    return structuredClone(example);
  },
};
export const exampleRequests: ProjectRequest[] = examples.map(
  ({ request }) => request,
);

export function output(result: AnalysisResult, done: string[]) {
  const confirmed = result.requirements.filter(
    (item) => item.classification === "confirmed" && !item.rejected,
  );
  const brief: ProjectBrief = {
    title: result.request.title,
    items: confirmed.map(({ id, description }) => ({ id, description })),
  };
  const checklist: Deliverable[] = confirmed
    .filter((item) => item.deliverable)
    .map(({ id, description }) => ({
      id,
      description,
      done: done.includes(id),
    }));
  return { brief, checklist };
}
