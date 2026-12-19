import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeYaml, detectUnit, splitLines } from "../src/analyze.ts";

describe("splitLines", () => {
  it("keeps line endings and strips CR", () => {
    const lines = splitLines("a\r\nb\nc");
    assert.deepEqual(lines.map((line) => [line.raw, line.eol]), [["a", "\r\n"], ["b", "\n"], ["c", ""]]);
  });

  it("separates indentation from content", () => {
    const line = splitLines("  key: value")[0];
    assert.equal(line.indentRaw, "  ");
    assert.equal(line.content, "key: value");
  });
});

describe("detectUnit", () => {
  it("falls back to 2 when there is nothing to measure", () => {
    assert.equal(detectUnit(splitLines("a: 1\nb: 2"), [false, false]), 2);
  });
});

describe("analyzeYaml", () => {
  it("leaves a clean 2-space file alone", () => {
    const input = "server:\n  host: localhost\n  port: 3000\n";
    const result = analyzeYaml(input);
    assert.equal(result.text, input);
    assert.deepEqual(result.fixes, []);
    assert.deepEqual(result.problems, []);
    assert.equal(result.unit, 2);
  });

  it("detects and keeps a 4-space file", () => {
    const input = "server:\n    host: localhost\n";
    const result = analyzeYaml(input);
    assert.equal(result.unit, 4);
    assert.deepEqual(result.fixes, []);
  });

  it("replaces tabs with spaces", () => {
    const result = analyzeYaml("server:\n\thost: localhost\n");
    assert.equal(result.text, "server:\n  host: localhost\n");
    assert.match(result.fixes[0].action, /tab indentation/);
  });

  it("normalizes inconsistent indentation to the detected unit", () => {
    const result = analyzeYaml("server:\n    host: localhost\nlogging:\n  level: info\n");
    assert.equal(result.unit, 2);
    assert.equal(result.text, "server:\n  host: localhost\nlogging:\n  level: info\n");
    assert.match(result.fixes[0].action, /4 -> 2/);
  });

  it("removes trailing spaces", () => {
    const result = analyzeYaml("key: value   \nnext: 1\n");
    assert.equal(result.text, "key: value\nnext: 1\n");
    assert.match(result.fixes[0].action, /trailing spaces/);
  });

  it("preserves CRLF", () => {
    const result = analyzeYaml("a: 1\r\nb: 2\r\n");
    assert.equal(result.text, "a: 1\r\nb: 2\r\n");
  });

  it("leaves block scalar content untouched", () => {
    const input = "script: |\n  echo one\n\techo two   \nnext: 1\n";
    const result = analyzeYaml(input);
    assert.equal(result.text, input);
    assert.ok(result.fixes.every((fix) => fix.line !== 3));
  });

  it("leaves multi-line quoted scalar content untouched", () => {
    const input = 'key: "line one\n   line two"\nnext: 1\n';
    const result = analyzeYaml(input);
    assert.equal(result.text, input);
  });

  it("leaves multi-line flow collections untouched", () => {
    const input = "list: [\n  1,\n    2\n]\n";
    const result = analyzeYaml(input);
    assert.equal(result.text, input);
    assert.deepEqual(result.problems, []);
  });

  it("reports duplicate keys at the same level", () => {
    const result = analyzeYaml("port: 3000\nhost: x\nport: 4000\n");
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0].message, /duplicate key "port" \(first at line 1\)/);
  });

  it("reports duplicate keys in nested mappings", () => {
    const result = analyzeYaml("a:\n  x: 1\n  x: 2\n");
    assert.equal(result.problems.length, 1);
    assert.equal(result.problems[0].line, 3);
  });

  it("does not flag the same key in different list items", () => {
    const result = analyzeYaml("- name: a\n  port: 1\n- name: b\n  port: 2\n");
    assert.deepEqual(result.problems, []);
  });

  it("does not flag the same key in different nested objects", () => {
    const result = analyzeYaml("a:\n  x: 1\nb:\n  x: 2\n");
    assert.deepEqual(result.problems, []);
  });

  it("reports a missing space after a mapping colon", () => {
    const result = analyzeYaml("port:3000\n");
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0].message, /no space after ':'/);
  });

  it("does not flag a URL value", () => {
    assert.deepEqual(analyzeYaml("url: https://example.com\n").problems, []);
  });

  it("reports an unclosed flow collection", () => {
    const result = analyzeYaml("list: [1, 2\n");
    assert.match(result.problems[0].message, /unclosed flow collection/);
  });

  it("reports an unexpected closing bracket", () => {
    assert.match(analyzeYaml("list: 1]\n").problems[0].message, /unexpected closing bracket/);
  });

  it("reports an unterminated quoted scalar", () => {
    const result = analyzeYaml('key: "open\n  more\n');
    assert.match(result.problems[0].message, /unterminated quoted scalar/);
    assert.equal(result.problems[0].line, 1);
  });

  it("reports indentation under a scalar line", () => {
    const result = analyzeYaml("key: value\n  other: 1\n");
    assert.match(result.problems[0].message, /does not open a block/);
  });

  it("does not flag a mapping that continues after a list dash", () => {
    assert.deepEqual(analyzeYaml("- name: x\n  value: y\n").problems, []);
  });

  it("reports a dedent that matches no open block", () => {
    const result = analyzeYaml("a:\n    b: 1\n   c: 2\n");
    assert.match(result.problems[0].message, /does not match an open block/);
  });

  it("keeps sequence items at the parent indent", () => {
    const input = "key:\n- a\n- b\n";
    assert.equal(analyzeYaml(input).text, input);
  });

  it("accepts document markers", () => {
    assert.deepEqual(analyzeYaml("---\na: 1\n...\n").problems, []);
  });

  it("handles empty input", () => {
    const result = analyzeYaml("");
    assert.equal(result.text, "");
    assert.deepEqual(result.fixes, []);
    assert.deepEqual(result.problems, []);
  });

  it("keeps a uniformly indented root as it is", () => {
    const input = "  a: 1\n  b: 2\n";
    assert.equal(analyzeYaml(input).text, input);
  });

  it("strips trailing spaces from comments but keeps their indentation", () => {
    const result = analyzeYaml("\t# note   \na: 1\n");
    assert.equal(result.text, "\t# note\na: 1\n");
    assert.equal(result.fixes.length, 1);
  });

  it("preserves trailing spaces inside block scalars", () => {
    const input = "script: |\n  echo hi   \nnext: 1\n";
    assert.equal(analyzeYaml(input).text, input);
  });
});
