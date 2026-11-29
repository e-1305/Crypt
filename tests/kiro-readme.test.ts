import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

// #378: the .kiro/ map lists every steering file, hook and agent, generated from the directory, never typed counts.
describe(".kiro/README.md", () => {
  const readme = readFileSync(".kiro/README.md", "utf8");
  for (const dir of ["steering", "hooks", "agents"]) {
    it(`lists every file in .kiro/${dir}`, () => {
      for (const f of readdirSync(`.kiro/${dir}`)) expect(readme, f).toContain(`(${dir}/${f})`);
    });
  }
  it("states each steering file's real inclusion mode", () => {
    for (const f of readdirSync(".kiro/steering")) {
      const mode = /inclusion:\s*(\w+)/.exec(readFileSync(`.kiro/steering/${f}`, "utf8"))?.[1];
      const row = readme.split("\n").find((l) => l.includes(`(steering/${f})`));
      expect(row?.split("|")[2]?.trim(), f).toBe(mode);
    }
  });
  it("states each agent's real tools", () => {
    for (const f of readdirSync(".kiro/agents")) {
      const tools = (JSON.parse(readFileSync(`.kiro/agents/${f}`, "utf8")) as { tools: string[] }).tools.join(", ");
      const row = readme.split("\n").find((l) => l.includes(`(agents/${f})`));
      expect(row?.split("|")[2]?.trim(), f).toBe(tools);
    }
  });
  it("does not hard-code counts that kiro:stats owns", () => {
    expect(readme).not.toMatch(/\b\d+\s+(specs|steering files|hooks|custom agents)\b/);
  });
});
