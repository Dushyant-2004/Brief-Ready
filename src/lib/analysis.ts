import { reviewedState } from "./decisions";
import { examples } from "@/fixtures/examples";
import type {
  AnalysisResult,
  Deliverable,
  ProjectBrief,
  ProjectRequest,
} from "./models";

export const exampleRequests: ProjectRequest[] = examples.map(
  ({ request }) => request,
);

export function output(result: AnalysisResult, done: string[]) {
  const reviewed = reviewedState(result);
  const confirmed = reviewed.requirements.filter(
    (item) =>
      item.classification === "confirmed" && !item.rejected && !item.excluded && !item.deferred,
  );
  const brief: ProjectBrief = {
    title: result.request.title,
    items: confirmed.map(({ id, description }) => ({ id, description })),
  };
  const seen = new Set<string>();
  const checklist: Deliverable[] = confirmed
    .filter((item) => item.deliverable)
    .map(({ id, description, checklistWording }) => ({
      id,
      description:
        checklistWording ??
        description.replace(
          /^(customers|users|visitors|clients) (?:should|must|can|need to) (.+)$/i,
          (_match, subject: string, action: string) =>
            "Enable " + subject.toLowerCase() + " to " + action,
        ),
      done: done.includes(id),
    }))
    .filter((row) => {
      const key = row.description.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return { brief, checklist, reviewed };
}
