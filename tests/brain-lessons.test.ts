/**
 * Lessons (shelf 11): the pipeline's "Ship and log -- to Lessons" loop.
 *
 * The content of a lesson is pure, so it is held to a string here. How it is
 * stored and read back (per-workspace rows, tenant RLS) is checked at the wiring
 * level the same way brain-load.test.ts checks who loads the method -- by the
 * code, not a database, because his brain folder is gitignored.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { lessonRecord, LESSON_SHELF } from "@/lib/brain/lessons";

describe("what a shipped piece becomes", () => {
  it("is a dated file on the lessons shelf, named by the item so a re-ship reconciles", () => {
    const rec = lessonRecord({ itemId: "abc", channel: "linkedin", recipe: "08-playbooks/point-of-view.md", topic: "Small teams" }, "2026-12-21");
    expect(rec.path).toBe(`${LESSON_SHELF}/2026-12-21-abc.md`);
    expect(rec.title).toBe("A linkedin piece shipped — 2026-12-21");
    expect(rec.labels).toMatchObject({ Shelf: LESSON_SHELF, Kind: "lesson", Channel: "linkedin", Date: "2026-12-21", Recipe: "08-playbooks/point-of-view.md" });
  });

  it("records the recipe that ran, and the topic, in the body", () => {
    const rec = lessonRecord({ itemId: "x", channel: "linkedin", recipe: "08-playbooks/point-of-view.md", topic: "Small teams" }, "2026-12-21");
    expect(rec.body).toContain("shipped clean");
    expect(rec.body).toContain("point-of-view");
    expect(rec.body).toContain("Topic: Small teams");
  });

  it("says plainly when no recipe fitted, and carries no Recipe label", () => {
    const rec = lessonRecord({ itemId: "x", channel: "linkedin", recipe: null, topic: null }, "2026-12-21");
    expect(rec.body).toContain("No recipe fitted");
    expect(rec.body).not.toContain("Topic:");
    expect(rec.labels).not.toHaveProperty("Recipe");
  });
});

describe("the loop is wired", () => {
  const ship = readFileSync("src/lib/pipeline/ship.ts", "utf8");
  const load = readFileSync("src/lib/brain/load.ts", "utf8");
  const lessons = readFileSync("src/lib/brain/lessons.ts", "utf8");

  it("ships, then logs a lesson -- and the log never blocks the ship", () => {
    // Written after the piece is already approved, inside a try so a failed
    // lesson is logged, not raised onto the person.
    expect(ship).toMatch(/writeLesson\(scope, \{ itemId/);
    expect(ship).toMatch(/try \{\s*\n\s*await writeLesson/);
  });

  it("carries lessons into writing and rewriting, never into a check or a reply", () => {
    expect(load).toMatch(/LEARNS[^\n]*=\s*\["write",\s*"rewrite"\]/);
    // The guard is the gate: a task not in LEARNS gets no lessons.
    expect(load).toMatch(/if \(!LEARNS\.includes\(task\)\) return \[\]/);
  });

  it("reads a workspace's own lessons, under its own tenant, capped", () => {
    expect(lessons).toMatch(/tenant_id = app_current_tenant\(\) AND shelf = \$2/);
    expect(lessons).toMatch(/LIMIT \$1/);
    // No-op without a workspace: nothing is learned into the shared brain here.
    expect(lessons).toMatch(/if \(!scope\.tenantId\) return/);
  });
});
