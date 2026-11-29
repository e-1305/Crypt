import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("open-source community profile", () => {
  it("has a Code of Conduct that links Contributor Covenant 2.1 and names a reporting path", () => {
    expect(existsSync("CODE_OF_CONDUCT.md")).toBe(true);
    const coc = read("CODE_OF_CONDUCT.md");
    expect(coc).toContain("https://www.contributor-covenant.org/version/2/1/code_of_conduct/");
    expect(coc).toMatch(/Security Advisory/);
    expect(coc).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it("has a PR template with the safety checklist", () => {
    expect(existsSync(".github/pull_request_template.md")).toBe(true);
    const t = read(".github/pull_request_template.md");
    for (const s of ["What and why", "How it was tested", "Tests pass", "No secrets", "never merges", "Dry run is still the default", "SIMULATED, DRY RUN, assumption"]) {
      expect(t).toContain(s);
    }
  });

  it("README has the badge row right under the title and a quick start", () => {
    const lines = read("README.md").split("\n");
    const row = lines.slice(0, 8).find((l) => l.includes("img.shields.io/npm/v/"));
    expect(row).toBeDefined();
    for (const s of ["img.shields.io/npm/v/@e-1305/crypt", "ci.yml", "license-MIT", "Built%20with-Kiro"]) expect(row).toContain(s);
    expect(read("README.md").slice(0, 3000)).toContain("npx @e-1305/crypt raid <");
  });
});
