import { createContext, useContext, useEffect } from "react";
import type { BackOfficeApi } from "../client/index.js";
import type { AppSettings, StaffMember } from "../shared.js";

/** What every page needs. Only there once the caller is known to be staff. */
export const StaffContext = createContext<{
  api: BackOfficeApi;
  me: StaffMember;
  settings: AppSettings;
  /** Tells screen reader users about a change they may not notice. */
  announce: (text: string) => void;
} | null>(null);

export function useStaff() {
  const context = useContext(StaffContext);
  if (!context) throw new Error("Back Office pages need a StaffContext.");
  return context;
}

/** What the app calls this Back Office. */
export const NameContext = createContext("Back Office");

/** Names the browser tab, and puts the app's own title back afterwards. */
export function useDocumentTitle(title: string) {
  const name = useContext(NameContext);
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · ${name}`;
    return () => {
      document.title = previous;
    };
  }, [title, name]);
}
