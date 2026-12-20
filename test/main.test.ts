import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { main } from "../src/main.ts";
import type { MainDeps } from "../src/main.ts";

const fixture = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

function harness(overrides: Partial<MainDeps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const deps: Partial<MainDeps> = { log: (line) => out.push(line), error: (line) => err.push(line), ...overrides };
  return { deps, out: () => out.join("\n"), err: () => err.join("\n") };
}

describe("main", () => {
  it("prints fixed YAML to stdout and the report to stderr", () => {
    const h = harness();
    const original = readFileSync(fixture("dirty.yaml"), "utf8");
    assert.equal(main([fixture("dirty.yaml")], h.deps), 0);
    const fixed = h.out();
    assert.match(fixed, /^name: demo$/m);
    assert.match(fixed, /^  host: localhost$/m);
    assert.ok(!fixed.includes("\t"));
    assert.ok(!/[ \t]$/m.test(fixed));
    assert.match(h.err(), /Fixed \(\d+\)/);
    assert.match(h.err(), /duplicate key "level"/);
    assert.equal(readFileSync(fixture("dirty.yaml"), "utf8"), original);
  });

  it("writes to --out instead of stdout", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "yamlfix-"));
    const out = path.join(dir, "fixed.yaml");
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--out", out], h.deps), 0);
    assert.equal(h.out(), "");
    assert.match(readFileSync(out, "utf8"), /^name: demo$/m);
    assert.match(h.err(), /wrote/);
  });

  it("refuses to overwrite the input file", () => {
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--out", fixture("dirty.yaml")], h.deps), 2);
    assert.match(h.err(), /refusing to overwrite/);
  });

  it("--check exits 0 on a clean file", () => {
    const h = harness();
    assert.equal(main([fixture("clean.yaml"), "--check"], h.deps), 0);
    assert.match(h.out(), /No problems found/);
  });

  it("--check exits 1 and writes nothing on a dirty file", () => {
    const h = harness();
    const original = readFileSync(fixture("dirty.yaml"), "utf8");
    assert.equal(main([fixture("dirty.yaml"), "--check"], h.deps), 1);
    assert.match(h.out(), /Would fix/);
    assert.equal(readFileSync(fixture("dirty.yaml"), "utf8"), original);
    assert.equal(h.err(), "");
  });

  it("keeps block scalar content in the fixed output", () => {
    const h = harness();
    assert.equal(main([fixture("block.yaml")], h.deps), 0);
    const fixed = h.out();
    assert.match(fixed, /^script: \|$/m);
    assert.match(fixed, /\ttabbed content/);
    assert.match(fixed, /^after: true$/m);
  });

  it("exits 2 when the file cannot be read", () => {
    const h = harness();
    assert.equal(main(["does-not-exist.yaml"], h.deps), 2);
    assert.match(h.err(), /cannot read/);
  });

  it("exits 2 on usage errors", () => {
    const h = harness();
    assert.equal(main([fixture("clean.yaml"), "--check", "--out", "x.yaml"], h.deps), 2);
  });

  it("prints help and exits 0", () => {
    const h = harness();
    assert.equal(main(["--help"], h.deps), 0);
    assert.match(h.out(), /Usage:/);
  });

  it("reads stdin when the file is -", () => {
    const h = harness({ readFile: () => "a:\n\tb: 1\n" });
    assert.equal(main(["-"], h.deps), 0);
    assert.match(h.out(), /^  b: 1$/m);
  });

  it("writes through the injected writer", () => {
    const written: Array<[string, string]> = [];
    const h = harness({ writeFile: (file, content) => written.push([file, content]) });
    assert.equal(main([fixture("clean.yaml"), "--out", "somewhere.yaml"], h.deps), 0);
    assert.equal(written.length, 1);
    assert.equal(written[0][0], "somewhere.yaml");
    assert.match(written[0][1], /host: localhost/);
  });

  it("--diff prints the changes as a unified diff instead of the fixed YAML", () => {
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--diff"], h.deps), 0);
    const out = h.out();
    assert.match(out, /^--- dirty\.yaml$/m);
    assert.match(out, /^\+\+\+ dirty\.yaml \(fixed\)$/m);
    assert.match(out, /^@@ /m);
    assert.match(out, /^-\s{4}host: localhost$/m);
    assert.match(out, /^\+\s{2}host: localhost$/m);
    assert.match(out, /^-\tport: 3000\s+$/m);
    assert.match(out, /^\+  port: 3000$/m);
    assert.match(h.err(), /Fixed/);
  });

  it("--diff with --out writes the file and still prints the diff", () => {
    const written: Array<[string, string]> = [];
    const h = harness({ writeFile: (file, content) => written.push([file, content]) });
    assert.equal(main([fixture("dirty.yaml"), "--diff", "--out", "fixed.yaml"], h.deps), 0);
    assert.equal(written.length, 1);
    assert.match(h.out(), /^@@ /m);
    assert.match(h.err(), /wrote/);
  });

  it("--diff prints nothing for a clean file", () => {
    const h = harness();
    assert.equal(main([fixture("clean.yaml"), "--diff"], h.deps), 0);
    assert.equal(h.out(), "");
  });

  it("--json --diff includes the diff in the report", () => {
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--json", "--diff"], h.deps), 0);
    const report = JSON.parse(h.out());
    assert.match(report.diff, /^--- /);
    assert.match(report.diff, /^\+  port: 3000$/m);
  });

  it("--check --diff prints the report and the diff", () => {
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--check", "--diff"], h.deps), 1);
    assert.match(h.out(), /Would fix/);
    assert.match(h.out(), /^@@ /m);
  });

  it("--json prints one report with fixes, problems and the fixed YAML", () => {
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--json"], h.deps), 0);
    const report = JSON.parse(h.out());
    assert.equal(report.check, false);
    assert.equal(report.file, fixture("dirty.yaml"));
    assert.ok(report.fixes.length > 0);
    assert.ok(report.problems.some((problem: { message: string }) => problem.message.includes("duplicate key")));
    assert.match(report.fixed, /^name: demo$/m);
    assert.ok(!report.fixed.includes("\t"));
    assert.equal(h.err(), "");
  });

  it("--json --check reports would-be fixes without the fixed text", () => {
    const h = harness();
    assert.equal(main([fixture("dirty.yaml"), "--json", "--check"], h.deps), 1);
    const report = JSON.parse(h.out());
    assert.equal(report.check, true);
    assert.equal(report.fixed, undefined);
    assert.ok(report.fixes.length > 0);
  });

  it("--json --check exits 0 on a clean file", () => {
    const h = harness();
    assert.equal(main([fixture("clean.yaml"), "--json", "--check"], h.deps), 0);
    const report = JSON.parse(h.out());
    assert.deepEqual(report.fixes, []);
    assert.deepEqual(report.problems, []);
  });

  it("--json --out writes the YAML and reports the path instead of the text", () => {
    const written: Array<[string, string]> = [];
    const h = harness({ writeFile: (file, content) => written.push([file, content]) });
    assert.equal(main([fixture("dirty.yaml"), "--json", "--out", "fixed.yaml"], h.deps), 0);
    assert.equal(written.length, 1);
    assert.equal(written[0][0], "fixed.yaml");
    const report = JSON.parse(h.out());
    assert.equal(report.out, "fixed.yaml");
    assert.equal(report.fixed, undefined);
  });
});
