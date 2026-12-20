import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HELP, parseArgs, UsageError } from "./args.ts";
import { analyzeYaml } from "./analyze.ts";
import { unifiedDiff } from "./diff.ts";
import { formatJson, formatReport } from "./report.ts";

export interface MainDeps {
  readFile: (file: string) => string;
  writeFile: (file: string, content: string) => void;
  resolve: (file: string) => string;
  log: (line: string) => void;
  error: (line: string) => void;
}

function defaultDeps(): MainDeps {
  return {
    readFile: (file) => (file === "-" ? readFileSync(0, "utf8") : readFileSync(file, "utf8")),
    writeFile: (file, content) => writeFileSync(file, content),
    resolve: (file) => path.resolve(file),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
  };
}

export function main(argv: string[], overrides: Partial<MainDeps> = {}): number {
  const deps: MainDeps = { ...defaultDeps(), ...overrides };

  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      deps.error(`yamlfix: ${error.message}`);
      deps.error("Try 'yamlfix --help'.");
      return 2;
    }
    throw error;
  }

  if (options.help) {
    deps.log(HELP);
    return 0;
  }

  const file = options.file ?? "-";
  if (options.out && file !== "-" && deps.resolve(options.out) === deps.resolve(file)) {
    deps.error(`yamlfix: refusing to overwrite the input file (${file}); choose another --out`);
    return 2;
  }

  let text: string;
  try {
    text = deps.readFile(file);
  } catch (error) {
    deps.error(`yamlfix: cannot read ${file}: ${(error as Error).message}`);
    return 2;
  }

  const result = analyzeYaml(text);
  const report = { file, unit: result.unit, fixes: result.fixes, problems: result.problems };
  const label = file === "-" ? "stdin" : path.basename(file);
  const diff = options.diff ? unifiedDiff(text, result.text, label, `${label} (fixed)`) : undefined;

  if (options.check) {
    deps.log(options.json ? formatJson(report, { check: true, out: null, fixed: result.text, diff }) : formatReport(report, true));
    if (!options.json && diff) deps.log(diff);
    return result.fixes.length + result.problems.length > 0 ? 1 : 0;
  }

  if (options.json) {
    if (options.out) deps.writeFile(options.out, result.text);
    deps.log(formatJson(report, { check: false, out: options.out, fixed: result.text, diff }));
    return 0;
  }

  const reportText = formatReport(report, false);
  if (options.out) {
    deps.writeFile(options.out, result.text);
    deps.error(reportText);
    deps.error(`yamlfix: wrote ${options.out}`);
    if (diff) deps.log(diff);
  } else {
    if (diff) deps.log(diff);
    else if (!options.diff) deps.log(result.text);
    deps.error(reportText);
  }
  return 0;
}
