export const WORKSPACE_STORAGE_KEY = "briefready.workspace.v1";
export const REVIEW_STORAGE_KEY = "briefready.review.v1";
export const QUESTIONNAIRE_STORAGE_KEY = "briefready.questionnaire.v1";

export function clearStoredWorkspace() {
  try {
    sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
    sessionStorage.removeItem(REVIEW_STORAGE_KEY);
    sessionStorage.removeItem(QUESTIONNAIRE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
}
