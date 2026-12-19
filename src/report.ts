import type { Fix, Problem } from "./analyze.ts";

export interface Report {
  file: string;
  unit: number;
  fixes: Fix[];
  problems: Problem[];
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
