import { DEFAULT_MODEL, isModel, type ModelId } from "./pricing";

// The user's chosen model lives in localStorage so it persists across the app
// without a real auth/user record yet.
const KEY = "banyan-model";

export function getModel(): ModelId {
  if (typeof window === "undefined") return DEFAULT_MODEL;
  return isModel(localStorage.getItem(KEY)) ? (localStorage.getItem(KEY) as ModelId) : DEFAULT_MODEL;
}

export function setStoredModel(m: ModelId): void {
  if (typeof window !== "undefined") localStorage.setItem(KEY, m);
}
