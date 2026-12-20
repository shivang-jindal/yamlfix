import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diffLines, unifiedDiff } from "../src/diff.ts";

describe("diffLines", () => {
  it("returns everything unchanged for equal inputs", () => {
    const lines = diffLines(["a", "b"], ["a", "b"]);
    assert.ok(lines.every((line) => line.kind === "same"));
  });

  it("reports a replacement as delete then add", () => {
    assert.deepEqual(diffLines(["a", "b", "c"], ["a", "B", "c"]), [
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "B" },
      { kind: "same", text: "c" },
    ]);
  });

  it("keeps common lines when a line is inserted", () => {
    const lines = diffLines(["a", "c"], ["a", "b", "c"]);
    assert.deepEqual(lines.filter((line) => line.kind !== "same"), [{ kind: "add", text: "b" }]);
  });

  it("degrades to delete-then-add past the cell cap instead of eating memory", () => {
    const before = Array.from({ length: 1500 }, (_, i) => `a${i}`);
    const after = Array.from({ length: 1500 }, (_, i) => `b${i}`);
    const lines = diffLines(before, after);
    assert.equal(lines.filter((line) => line.kind === "del").length, 1500);
    assert.equal(lines.filter((line) => line.kind === "add").length, 1500);
  });
});

describe("unifiedDiff", () => {
  it("returns an empty string when nothing changed", () => {
    assert.equal(unifiedDiff("a\nb\n", "a\nb\n"), "");
  });

  it("prints a hunk with context for one changed line", () => {
    assert.equal(
      unifiedDiff("a\nb\nc", "a\nB\nc"),
      ["--- original", "+++ fixed", "@@ -1,3 +1,3 @@", " a", "-b", "+B", " c"].join("\n"),
    );
  });

  it("handles an insertion at the start", () => {
    assert.equal(
      unifiedDiff("a", "x\na"),
      ["--- original", "+++ fixed", "@@ -1 +1,2 @@", "+x", " a"].join("\n"),
    );
  });

  it("handles deleting the only line", () => {
    assert.equal(unifiedDiff("a", ""), ["--- original", "+++ fixed", "@@ -1 +0,0 @@", "-a"].join("\n"));
  });

  it("splits distant changes into separate hunks with correct line numbers", () => {
    const before = Array.from({ length: 10 }, (_, i) => String(i + 1)).join("\n");
    const after = before.split("\n").map((line) => (line === "2" || line === "9" ? `${line}b` : line)).join("\n");
    const hunks = unifiedDiff(before, after).split("\n").filter((line) => line.startsWith("@@"));
    assert.deepEqual(hunks, ["@@ -1,5 +1,5 @@", "@@ -6,5 +6,5 @@"]);
  });

  it("normalizes CRLF for display", () => {
    const diff = unifiedDiff("a:\r\n\tb: 1\r\n", "a:\r\n  b: 1\r\n");
    assert.match(diff, /^-\tb: 1$/m);
    assert.match(diff, /^\+  b: 1$/m);
    assert.ok(!diff.includes("\r"));
  });

  it("uses the given labels", () => {
    const diff = unifiedDiff("a", "b", "in.yaml", "in.yaml (fixed)");
    assert.match(diff, /^--- in\.yaml$/m);
    assert.match(diff, /^\+\+\+ in\.yaml \(fixed\)$/m);
  });
});
