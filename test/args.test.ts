import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseArgs, UsageError } from "../src/args.ts";

describe("parseArgs", () => {
  it("takes one file", () => {
    assert.equal(parseArgs(["config.yaml"]).file, "config.yaml");
  });

  it("accepts - for stdin", () => {
    assert.equal(parseArgs(["-"]).file, "-");
  });

  it("takes --out with a value", () => {
    assert.equal(parseArgs(["a.yaml", "--out", "fixed.yaml"]).out, "fixed.yaml");
  });

  it("takes --out=value", () => {
    assert.equal(parseArgs(["a.yaml", "--out=fixed.yaml"]).out, "fixed.yaml");
  });

  it("takes --check", () => {
    assert.equal(parseArgs(["a.yaml", "--check"]).check, true);
  });

  it("takes --json", () => {
    assert.equal(parseArgs(["a.yaml", "--json"]).json, true);
    assert.equal(parseArgs(["a.yaml"]).json, false);
  });

  it("takes --diff", () => {
    assert.equal(parseArgs(["a.yaml", "--diff"]).diff, true);
    assert.equal(parseArgs(["a.yaml"]).diff, false);
  });

  it("rejects --check together with --out", () => {
    assert.throws(() => parseArgs(["a.yaml", "--check", "--out", "b.yaml"]), UsageError);
  });

  it("requires a file", () => {
    assert.throws(() => parseArgs([]), /missing <file>/);
  });

  it("rejects two files", () => {
    assert.throws(() => parseArgs(["a.yaml", "b.yaml"]), /unexpected argument/);
  });

  it("rejects unknown options", () => {
    assert.throws(() => parseArgs(["a.yaml", "--yolo"]), /unknown option/);
  });

  it("lets --help through", () => {
    assert.equal(parseArgs(["--help"]).help, true);
  });
});
