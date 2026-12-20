export interface Options {
  file: string | null;
  out: string | null;
  check: boolean;
  json: boolean;
  diff: boolean;
  help: boolean;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export const HELP = `yamlfix - repair YAML indentation

Usage:
  yamlfix <file> [--out file] [--check] [--json] [--diff]

Arguments:
  <file>        YAML file to fix (use - to read stdin)

Options:
  --out <file>  Write the fixed YAML to this file instead of stdout
  --check       Do not write anything; exit 1 if there is anything to fix or
                report
  --json        Print one machine-readable report instead of the text report.
                Without --out the fixed YAML is included in the report
  --diff        Print a unified diff (before/after) of the changes to stdout
                instead of the fixed YAML. With --json it is a "diff" field
  --help, -h    Show this help

Fixes tab indentation (tabs become spaces), inconsistent indentation (every
block is normalized to the file's detected indent unit), and trailing spaces.
Reports duplicate keys (YAML keeps the last value), a missing space after a
mapping colon, stray indentation under a scalar, unbalanced flow collections
and unterminated quoted scalars.

Block scalar content (| and >), multi-line quoted scalars and multi-line flow
collections are left untouched, because their indentation is data.

This is a line-based sanity checker, not a full YAML parser. It never claims a
file is valid YAML.

Exit codes: 0 nothing to report (or fixed), 1 --check found problems, 2 usage
or read error.`;

export function parseArgs(argv: string[]): Options {
  const options: Options = { file: null, out: null, check: false, json: false, diff: false, help: false };
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out") {
      const value = argv[++i];
      if (!value) throw new UsageError("--out needs a file path");
      options.out = value;
    } else if (arg.startsWith("--out=")) {
      options.out = arg.slice("--out=".length);
      if (!options.out) throw new UsageError("--out needs a file path");
    } else if (arg === "--check") {
      options.check = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--diff") {
      options.diff = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg.startsWith("-") && arg !== "-") {
      throw new UsageError(`unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (options.help) return options;
  if (positional.length === 0) throw new UsageError("missing <file>");
  if (positional.length > 1) throw new UsageError(`unexpected argument: ${positional[1]}`);
  if (options.check && options.out) throw new UsageError("--check and --out cannot be combined");
  options.file = positional[0];
  return options;
}
