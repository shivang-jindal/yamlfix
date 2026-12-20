import type { Fix, Problem } from "./analyze.ts";

export interface Report {
  file: string;
  unit: number;
  fixes: Fix[];
  problems: Problem[];
}

export interface JsonReport {
  file: string;
  indentUnit: number;
  check: boolean;
  fixes: Fix[];
  problems: Problem[];
  /** Present when the fixed YAML was written to a file. */
  out?: string;
  /** Present when the fixed YAML was not written anywhere; carries it instead. */
  fixed?: string;
  /** Present with --diff: unified before/after of the changes. */
  diff?: string;
}

export function formatJson(report: Report, options: { check: boolean; out: string | null; fixed: string; diff?: string }): string {
  const json: JsonReport = {
    file: report.file,
    indentUnit: report.unit,
    check: options.check,
    fixes: report.fixes,
    problems: report.problems,
  };
  if (options.out) json.out = options.out;
  else if (!options.check) json.fixed = options.fixed;
  if (options.diff) json.diff = options.diff;
  return JSON.stringify(json, null, 2);
}

export function formatReport(report: Report, check: boolean): string {
  const lines: string[] = [`yamlfix${check ? " --check" : ""}: ${report.file}`, `  indent unit: ${report.unit} spaces`];

  if (report.fixes.length > 0) {
    lines.push("", `${check ? "Would fix" : "Fixed"} (${report.fixes.length}):`);
    for (const fix of report.fixes) lines.push(`  line ${fix.line}: ${fix.action}`);
  }

  if (report.problems.length > 0) {
    lines.push("", `Problems (${report.problems.length}):`);
    for (const problem of report.problems) lines.push(`  line ${problem.line}: ${problem.message}`);
  }

  if (report.fixes.length === 0 && report.problems.length === 0) lines.push("", "No problems found.");
  return lines.join("\n");
}
