// @vitest-environment node
import { build, type Rolldown } from "vite";
import { expect, test } from "vitest";

// For browsers without light-dark(), a bundler turns it into two variables, and
// sets them only in rules with a `color-scheme`. All of our colors need them.
test("the themes keep their colors in a production build", async () => {
  const { output } = (await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      cssTarget: "chrome111",
      rolldownOptions: { input: "src/react/styles.css" },
    },
  })) as Rolldown.RolldownOutput;
  const file = output.find((one) => one.fileName.endsWith(".css"));
  const css = String(file?.type === "asset" && file.source);
  expect(css).toContain("--bo-background:");
  expect(css).not.toContain("light-dark(");
  for (const theme of ["light", "dark"]) {
    const [, rule] = css.match(`\\[data-theme="?${theme}"?\\]{([^}]*)}`)!;
    expect(rule).toContain(`--lightningcss-${theme}:initial`);
  }
});
