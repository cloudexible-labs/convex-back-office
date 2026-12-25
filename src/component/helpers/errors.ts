import { ConvexError } from "convex/values";
import type { BackOfficeError, ErrorCode } from "../../shared.js";

/** For anything a person can cause. The message is shown to them as it is. */
export function fail(code: ErrorCode, message: string): never {
  throw new ConvexError<BackOfficeError>({ code, message });
}
