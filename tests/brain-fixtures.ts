/**
 * Guarding the tests that read Sahil's brain off disk.
 *
 * `sahil_gandhi_files/` is his material and this repository is public, so the
 * folder is gitignored and is not present in CI (see brain-parse.test.ts). A
 * handful of suites assert that the product matches what he actually wrote, so
 * they open those files. Where his folder is present -- his machine, or a CI
 * that mounts it -- the assertion runs; where it is absent it is skipped rather
 * than failing the build. The logic and committed-file checks in the same tests
 * always run either way.
 */
import { existsSync, readFileSync } from "node:fs";
import { expect } from "vitest";

export const BRAIN_ROOT = "sahil_gandhi_files";

/** Whether Sahil's brain folder is on disk here. False in CI. */
export const BRAIN_PRESENT = existsSync(BRAIN_ROOT);

/**
 * Assert that one of his files contains each needle. A no-op when his folder is
 * not here, so the surrounding test still runs its logic and committed-file
 * checks. `path` is the full repo-relative path the test already used.
 */
export function expectBrain(path: string, ...needles: string[]) {
  if (!BRAIN_PRESENT) return;
  const text = readFileSync(path, "utf8");
  for (const needle of needles) expect(text).toContain(needle);
}
