# yamlfix

Repair YAML indentation.

## What it solves

YAML breaks in silence:

```yaml
server:
    host: localhost
	port: 3000
```

One tab where a space should be, a block indented by four spaces instead of
two, a duplicate key that quietly keeps the last value - and the app either
fails with a message about the wrong line or, worse, starts with the wrong
config. `yamlfix` normalizes indentation line by line, reports what it changed
and what looks structurally wrong, and never touches the places where
indentation is data - block scalars (`|` and `>`), multi-line quoted scalars and
multi-line flow collections.

It is a line-based sanity checker, not a YAML parser, and it does not pretend
to be one.

## Before / after

Before - a hand-edited `config.yaml`:

```yaml
name: demo
server:
    host: localhost
	port: 3000   
logging:
  level: info
  level: debug
```

After - `yamlfix config.yaml --check`:

```
yamlfix --check: config.yaml
  indent unit: 2 spaces

Would fix (3):
  line 3: indentation 4 -> 2
  line 4: trailing spaces removed
  line 4: tab indentation replaced with 2 spaces

Problems (2):
  line 4: indentation 2 does not match an open block; treated as level 2
  line 7: duplicate key "level" (first at line 6); YAML keeps the last value
```

`yamlfix config.yaml` writes the fixed YAML; `yamlfix config.yaml --diff`
shows the exact before/after lines instead.

## When to use it

- Kubernetes manifests, CI workflows or `docker-compose.yml` fail with a YAML
  error and you cannot see the tab.
- A file was copied between editors and mixed tabs with spaces.
- You suspect a duplicate key is silently overriding a value.
- You want a pre-commit check: `yamlfix x.yaml --check` exits 1 on anything to
  fix or report.
- You want to review the change before applying it: `--diff`.

## Install

```sh
npm install -g yamlfix
# or from the repo
node src/cli.ts config.yaml
```

Requires Node 24 or newer.

## Usage

```
yamlfix <file> [--out file] [--check] [--json] [--diff]
```

`<file>` can be `-` to read stdin.

| Option | Meaning |
| --- | --- |
| `--out <file>` | Write the fixed YAML there instead of stdout. Refuses to overwrite the input. |
| `--check` | Write nothing. Exit 1 if there is anything to fix or report. |
| `--json` | Print one machine-readable report instead of the text report. |
| `--diff` | Print a unified diff of the changes to stdout instead of the fixed YAML. |
| `--help`, `-h` | Show help. |

`--json` prints `{ file, indentUnit, check, fixes, problems }` to stdout and
nothing else. Without `--out` the fixed YAML is included as `fixed`; with
`--out` the YAML is written to the file and the report carries `out` instead.
With `--check` there is no fixed text at all - just what would change. With
`--diff` the report also carries the unified diff as `diff`.

Exit codes: `0` nothing to report (or fixed), `1` `--check` found problems,
`2` usage or read error.

The fixed YAML goes to stdout (or `--out`), the report goes to stderr, so
`yamlfix config.yaml > fixed.yaml` gives you clean YAML on stdout.

## What it fixes

- **tabs** used for indentation - expanded to spaces
- **inconsistent indentation** - every block is normalized to the indent unit
  detected from the file itself (2, 4, whatever it mostly uses)
- **trailing spaces** - except inside block scalars, where they are data

Every changed line is reported with its line number and the old/new indent.

## What it reports without touching

- **duplicate keys** in the same mapping (YAML keeps the last value; the first
  occurrence is unreachable). Not removed: deleting a key can delete a whole
  nested block.
- **`key:value`** with no space after the colon - YAML reads that as one plain
  scalar, not a mapping.
- **indentation under a scalar** - a line indented below a line that does not
  open a block; YAML folds it into the previous value.
- **a dedent that matches no open block** - invalid YAML; the nearest level is
  used and the guess is reported.
- **unbalanced flow collections** (`[` / `{` never closed, or a stray `]`).
- **unterminated quoted scalars**.
- **empty mapping keys** (`: value`).

## Example

`config.yaml`:

```yaml
name: demo
server:
    host: localhost
	port: 3000
logging:
  level: info
  level: debug
```

```
$ yamlfix config.yaml --check
yamlfix --check: config.yaml
  indent unit: 2 spaces

Would fix (3):
  line 3: indentation 4 -> 2
  line 4: trailing spaces removed
  line 4: tab indentation replaced with 2 spaces

Problems (2):
  line 4: indentation 2 does not match an open block; treated as level 2
  line 7: duplicate key "level" (first at line 6); YAML keeps the last value
```

Fixed output keeps the structure and the duplicate key (reported, not
deleted):

```yaml
name: demo
server:
  host: localhost
  port: 3000
logging:
  level: info
  level: debug
```

## Limits (honest ones)

- It does not parse YAML. It cannot tell you a file is valid, and complex
  constructs (anchors, tags, multi-document streams, flow maps spanning lines)
  are only tracked at a line level.
- The indent unit is a guess from the most common indent step. A file with
  mixed styles is normalized to one unit, which can change nesting for
  genuinely ambiguous lines - the report says which lines moved.
- A tab inside a comment's indentation is left alone (comments are not
  structure).
- Duplicate keys are reported, never removed.
- Block scalar content, multi-line quoted scalars and multi-line flow
  collections are skipped entirely, even when their own indentation is
  wrong - fixing them could change values.
- Files are read whole; YAML configs are small.

## Layout

```
src/
  analyze.ts  line splitting, block/quote/flow classification, indent
              normalization, duplicate-key scopes, sanity checks
  diff.ts     unified before/after diff for --diff
  report.ts   the text report
  args.ts     argument parsing and --help
  main.ts     orchestration, --check, output handling
  cli.ts      entry point
test/         node:test suites and real fixture YAML files
```

## Development

```sh
npm test
node src/cli.ts --help
```

## License

MIT
