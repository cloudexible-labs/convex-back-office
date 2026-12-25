// DEMO ONLY. This is the browser's half of the pretend sign-in in
// convex/demo.ts: it asks for a session as whoever you pick, with no password.
// In a real app, your sign-in library's Convex provider takes its place.
import { ConvexHttpClient } from "convex/browser";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { api } from "../convex/_generated/api.js";

export const PEOPLE = {
  olivia: "Olivia, an owner",
  max: "Max, a member",
  ivy: "Ivy, invited",
  uma: "Uma, invited, email not verified",
  sam: "Sam, not on the staff list",
};
export type DemoPerson = keyof typeof PEOPLE;

const STORAGE_KEY = "back-office-demo-person";
const CHANGED = "back-office-demo-person-changed";

export function pickPerson(person: DemoPerson | null) {
  if (person) localStorage.setItem(STORAGE_KEY, person);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGED));
}

export function usePerson() {
  const stored = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(CHANGED, onChange);
      return () => window.removeEventListener(CHANGED, onChange);
    },
    () => localStorage.getItem(STORAGE_KEY),
  );
  return stored && stored in PEOPLE ? (stored as DemoPerson) : null;
}

// Separate from the app's client, which waits for this token.
const http = new ConvexHttpClient(import.meta.env.VITE_CONVEX_URL);

export function useDemoAuth() {
  const person = usePerson();
  const fetchAccessToken = useCallback(
    async () =>
      person ? await http.action(api.demo.signIn, { person }) : null,
    [person],
  );
  return useMemo(
    () => ({
      isLoading: false,
      isAuthenticated: person !== null,
      fetchAccessToken,
    }),
    [person, fetchAccessToken],
  );
}
