/// <reference types="vite/client" />
import mcp from "@convex-dev/mcp/test";
import type { TestConvex } from "convex-test";
import {
  componentsGeneric,
  type GenericSchema,
  type SchemaDefinition,
} from "convex/server";
import schema from "./component/schema.js";
import type { ComponentApi } from "./component/_generated/component.js";
const modules = import.meta.glob("./component/**/*.ts");

/**
 * Register the component with the test convex instance.
 * @param t - The test convex instance, e.g. from calling `convexTest`.
 * @param name - The name of the component, as registered in convex.config.ts.
 */
export function register<
  Schema extends SchemaDefinition<GenericSchema, boolean>,
>(t: TestConvex<Schema>, name: string = "backOffice") {
  t.registerComponent(name, schema, modules);
  mcp.register(t, `${name}/mcp`);
  return componentsGeneric()[name] as unknown as ComponentApi;
}
export default { register, schema, modules };
