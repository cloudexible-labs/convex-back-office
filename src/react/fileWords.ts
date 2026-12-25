import type { FileType } from "../shared.js";

export const TYPE_NAMES: Record<FileType, string> = {
  html: "HTML",
  markdown: "Markdown",
  text: "Text",
  image: "Picture",
  other: "Other",
};

/** "812 bytes", "24 KB" or "1.5 MB" */
export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  const kilobytes = bytes / 1024;
  if (kilobytes < 1000) return `${Math.round(kilobytes)} KB`;
  return `${Number((kilobytes / 1024).toFixed(1))} MB`;
}
