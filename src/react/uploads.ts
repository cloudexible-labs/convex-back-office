import { useMutation } from "convex/react";
import { useSyncExternalStore } from "react";
import { LIMITS } from "../shared.js";
import { useStaff } from "./context.js";
import { errorMessage } from "./forms.js";

/** A file on its way in. */
export type Upload = {
  key: number;
  file: File;
  state: "sending" | "ready" | "failed";
  /** From 0 to 1. */
  progress: number;
  error: string | null;
  /** False when trying again would fail in the same way. */
  canRetry: boolean;
  /** What the server knows it by, once it is ready. */
  uploadId: string | null;
};

// Outside of React, so an upload goes on while the person looks at another
// page, and is there when they come back.
const uploads = new Map<string, Upload[]>();
const requests = new Map<number, XMLHttpRequest>();
const listeners = new Set<() => void>();
const NONE: Upload[] = [];
let lastKey = 0;

function set(place: string, next: (current: Upload[]) => Upload[]) {
  uploads.set(place, next(uploads.get(place) ?? NONE));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Uploads files for one place, such as a comment. With `onReady` each of them
 * is used as soon as it has arrived. Otherwise they stay in the list until they
 * are cleared.
 */
export function useUploads(
  name: string,
  onReady?: (uploadId: string, file: File) => Promise<unknown>,
) {
  const { api, me } = useStaff();
  const start = useMutation(api.startUpload);
  const finish = useMutation(api.finishUpload);
  // Someone else may sign in on the same screen.
  const place = `${me.id} ${name}`;
  const list = useSyncExternalStore(
    subscribe,
    () => uploads.get(place) ?? NONE,
    () => NONE,
  );

  const change = (key: number, fields: Partial<Upload>) =>
    set(place, (all) =>
      all.map((one) => (one.key === key ? { ...one, ...fields } : one)),
    );
  const take = (key: number) =>
    set(place, (all) => all.filter((one) => one.key !== key));
  const isThere = (key: number) =>
    (uploads.get(place) ?? NONE).some((one) => one.key === key);

  async function run({ key, file }: Upload) {
    try {
      const { uploadId, url, contentType } = await start({});
      if (!isThere(key)) return;
      const storageId = await send(key, url, contentType, file, (progress) =>
        change(key, { progress }),
      );
      await finish({ uploadId, storageId, fileName: file.name });
      if (!isThere(key)) return;
      if (onReady) {
        await onReady(uploadId, file);
        take(key);
      } else {
        change(key, { state: "ready", uploadId });
      }
    } catch (reason) {
      change(key, { state: "failed", error: errorMessage(reason) });
    }
  }

  function add(files: Iterable<File>) {
    const added = [...files].map((file): Upload => {
      const isTooBig = file.size > LIMITS.fileSize;
      return {
        key: ++lastKey,
        file,
        state: isTooBig ? "failed" : "sending",
        progress: 0,
        error: isTooBig
          ? `Files can be at most ${LIMITS.fileSize / 1024 / 1024} MB.`
          : null,
        canRetry: !isTooBig,
        uploadId: null,
      };
    });
    set(place, (all) => [...all, ...added]);
    for (const upload of added) if (upload.canRetry) void run(upload);
  }

  function retry(upload: Upload) {
    change(upload.key, { state: "sending", progress: 0, error: null });
    void run(upload);
  }

  function remove({ key }: Upload) {
    take(key);
    requests.get(key)?.abort();
  }

  return { list, add, retry, remove, clear: () => set(place, () => NONE) };
}

export type Uploads = ReturnType<typeof useUploads>;

/** Not `fetch`, which doesn't say how far it is. */
function send(
  key: number,
  url: string,
  contentType: string,
  file: File,
  onProgress: (progress: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () =>
      reject({
        data: {
          message:
            "The file didn’t get through. Check your connection, then try again.",
        },
      });
    request.open("POST", url);
    request.setRequestHeader("Content-Type", contentType);
    request.upload.onprogress = ({ loaded, total }) =>
      onProgress(loaded / total);
    request.onload = () => {
      if (request.status !== 200) return fail();
      resolve(JSON.parse(request.responseText).storageId);
    };
    request.onerror = fail;
    request.onabort = fail;
    request.onloadend = () => requests.delete(key);
    requests.set(key, request);
    request.send(file);
  });
}
