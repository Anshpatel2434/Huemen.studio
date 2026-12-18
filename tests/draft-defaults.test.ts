/**
 * The Draft dialog opens on what the project already is.
 *
 * Twice now the dialog has asked for something the project already knew: the
 * 2026-11-19 QA found it opening on "LinkedIn post" with no pillar in every
 * project, and 2026-12-18 found the topic field blank inside a project that
 * has a topic. Format and pillar were fixed by passing them in; the topic was
 * left out of the same fix. These pin all three at the call sites, since the
 * defaults are props and nothing else would notice them going missing.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("the Draft dialog's defaults", () => {
  it("takes the topic from the open piece, then from the project", () => {
    const board = read("src/app/w/[id]/p/[pid]/content/content-board.tsx");
    const call = board.slice(board.indexOf("<DraftModal"));
    expect(call.slice(0, call.indexOf("/>"))).toContain("defaultTopic={selected?.topic ?? projectTopic");
  });

  it("still takes the format and the pillar from the project", () => {
    const board = read("src/app/w/[id]/p/[pid]/content/content-board.tsx");
    const call = board.slice(board.indexOf("<DraftModal"));
    const props = call.slice(0, call.indexOf("/>"));
    expect(props).toContain("defaultFormat={projectFormat");
    expect(props).toContain("defaultPillar={projectPillarId");
  });

  it("is given the project's topic by the page that renders the board", () => {
    expect(read("src/app/w/[id]/p/[pid]/content/page.tsx")).toContain("projectTopic={pieceTopic(project)}");
  });

  it("carries the topic to the rail's add panel too, so both doors agree", () => {
    expect(read("src/app/w/[id]/p/[pid]/layout.tsx")).toContain("topic: pieceTopic(project)");
    expect(read("src/app/w/[id]/p/[pid]/shell.tsx")).toContain("topic={project.topic}");
    expect(read("src/app/w/[id]/p/[pid]/add-panel.tsx")).toContain("defaultTopic={topic}");
  });

  it("lets the dialog seed its own field from the default", () => {
    expect(read("src/components/draft-modal.tsx")).toContain("useState(defaultTopic)");
  });
});
