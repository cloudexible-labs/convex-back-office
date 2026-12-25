import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type RefObject,
} from "react";

const hasFiles = (event: DragEvent) =>
  event.dataTransfer.types.includes("Files");

/**
 * Lets files be dropped on an element. Where one is inside of another, the
 * inner one gets them.
 */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [isOver, setIsOver] = useState(false);
  return {
    isOver,
    dropProps: {
      onDragOver: (event: DragEvent) => {
        if (!hasFiles(event)) return;
        setIsOver(!event.defaultPrevented);
        if (event.defaultPrevented) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsOver(false);
        }
      },
      onDrop: (event: DragEvent) => {
        setIsOver(false);
        if (!hasFiles(event) || event.defaultPrevented) return;
        event.preventDefault();
        onFiles([...event.dataTransfer.files]);
      },
    },
  };
}

/** For the whole interface: a file that misses would replace the page. */
export const ignoreDroppedFiles = {
  onDragOver: (event: DragEvent) => {
    if (!hasFiles(event) || event.defaultPrevented) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  },
  onDrop: (event: DragEvent) => {
    if (hasFiles(event)) event.preventDefault();
  },
};

/** The files in a paste. Cells and formatted text also come as a picture. */
export function pastedFiles(data: DataTransfer | null) {
  if (!data) return [];
  const isText =
    data.types.includes("text/plain") && data.types.includes("text/html");
  return isText ? [] : [...data.files];
}

/** Takes files that are pasted on a page, but not in a field or a dialog. */
export function usePaste(
  container: RefObject<HTMLElement | null>,
  onFiles: (files: File[]) => void,
) {
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const target = event.target as Element;
      const isHere =
        target === document.body || container.current?.contains(target);
      if (event.defaultPrevented || !isHere) return;
      if (target.closest("input, textarea, select, dialog")) return;
      const files = pastedFiles(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      latest.current(files);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [container]);
}
