import { useAction, usePaginatedQuery } from "convex/react";
import { createContext, useEffect, useState } from "react";
import {
  LIMITS,
  type FileContent,
  type FileVersion,
  type LibraryFile,
  type Task,
} from "../shared.js";
import { useStaff } from "./context.js";
import { errorMessage } from "./forms.js";

/** What surrounds a file, for asking for approval of it. */
export const FileTaskContext = createContext<{
  /** The task it is on, or null. */
  task: Task | null;
  /** Called right before a request is made, as its button goes away then. */
  onAsk: () => void;
}>({ task: null, onAsk: () => {} });

export function versionName(version: FileVersion, latest: FileVersion) {
  const words = [`Version ${version.number}`];
  if (version.number === latest.number) words.push("latest");
  if (version.approval) {
    words.push(
      version.approval.approvedAt === null
        ? "waiting for approval"
        : "approved",
    );
  }
  return words.join(", ");
}

/** All of them, newest first. Until they are loaded, only the latest. */
export function useVersions(file: LibraryFile) {
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listFileVersions,
    file.version.number > 1 ? { fileId: file.id } : "skip",
    { initialNumItems: LIMITS.page },
  );
  useEffect(() => {
    if (status === "CanLoadMore") loadMore(LIMITS.page);
  }, [status, loadMore]);
  return {
    versions: results.length > 0 ? results : [file.version],
    isLoading: file.version.number > 1 && status !== "Exhausted",
  };
}

export type Content = ReturnType<typeof useContent>;

/** Loads what is in a version. Nothing is loaded that can't be shown. */
export function useContent(version: FileVersion) {
  const { api } = useStaff();
  const read = useAction(api.readFile);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    file: FileContent | null;
    error: string | null;
  } | null>(null);
  const { id: versionId } = version;
  const key = `${versionId} ${attempt}`;
  const canShow = version.type !== "other";

  useEffect(() => {
    if (!canShow) return;
    let isWanted = true;
    read({ versionId }).then(
      (file) => isWanted && setResult({ key, file, error: null }),
      (reason) =>
        isWanted && setResult({ key, file: null, error: errorMessage(reason) }),
    );
    return () => {
      isWanted = false;
    };
  }, [read, versionId, key, canShow]);

  const current = result?.key === key ? result : null;
  return {
    canShow,
    isLoading: canShow && !current,
    file: current?.file ?? null,
    error: current?.error ?? null,
    retry: () => setAttempt(attempt + 1),
  };
}
