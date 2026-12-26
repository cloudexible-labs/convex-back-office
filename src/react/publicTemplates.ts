import { useAction, useQuery } from "convex/react";
import { useEffect } from "react";
import { useStaff } from "./context.js";
import { useSubmit } from "./forms.js";

/**
 * The public templates that are kept here, which are there at once. Showing
 * them also asks for newer ones, and those take their place when they come.
 */
export function usePublicTemplates() {
  const { api } = useStaff();
  const list = useQuery(api.listPublicTemplates, {});
  const refresh = useAction(api.refreshPublicTemplates);
  const { pending, error, submit } = useSubmit();
  const isOn = list !== undefined && list.repository !== null;
  const load = () => void submit(() => refresh({}));
  useEffect(() => {
    if (isOn) load();
    // Once for each visit. `load` is another one with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOn]);
  const problem = error ?? list?.problem ?? null;
  return {
    list,
    /** Why there may be newer ones, or none at all, in words. */
    problem,
    /** When that went wrong, unless it never got as far as the server. */
    triedAt: error === null ? (list?.triedAt ?? null) : null,
    /** Whether there is nothing to show yet, not even a problem. */
    isLoading:
      list === undefined ||
      (isOn && list.loadedAt === null && problem === null),
    isRefreshing: pending,
    load,
  };
}

/** Where the repository is, for people. It can be a server on this machine. */
export const addressOf = (repository: string) =>
  repository.startsWith("http:")
    ? repository
    : `https://github.com/${repository}`;
