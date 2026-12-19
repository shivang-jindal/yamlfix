export interface YamlLine {
  number: number;
  raw: string;
  eol: string;
  indentRaw: string;
  content: string;
  blank: boolean;
  comment: boolean;
}

export interface Fix {
  line: number;
  action: string;
}

export interface Problem {
  line: number;
  message: string;
}

export interface AnalyzeResult {
  text: string;
  fixes: Fix[];
  problems: Problem[];
  unit: number;
}

export function splitLines(input: string): YamlLine[] {
  const parts = input.split("\n");
  return parts.map((raw, index) => {
    const last = index === parts.length - 1;
    const hasCr = raw.endsWith("\r");
    const body = hasCr ? raw.slice(0, -1) : raw;
    const eol = last ? "" : hasCr ? "\r\n" : "\n";
    const indentRaw = /^[ \t]*/.exec(body)?.[0] ?? "";
    const content = body.slice(indentRaw.length);
    return {
      number: index + 1,
      raw: body,
      eol,
      indentRaw,
      content,
      blank: content.trim() === "",
      comment: content.startsWith("#"),
    };
  });
}

export function expandIndent(indent: string, unit: number): string {
  return indent.replace(/\t/g, " ".repeat(unit));
}

/**
 * Find the first colon outside quotes.
 * `spaced` is false for `key:value`, which YAML reads as one plain scalar.
 */
export function findMappingColon(text: string): { index: number; spaced: boolean } {
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === '"' || char === "'") {
      const quote = char;
      i++;
      while (i < text.length) {
        if (quote === '"' && text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          if (quote === "'" && text[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (char === "#" && (i === 0 || /\s/.test(text[i - 1]))) return { index: -1, spaced: false };
    if (char === ":") return { index: i, spaced: i + 1 >= text.length || /\s/.test(text[i + 1]) };
    i++;
  }
  return { index: -1, spaced: false };
}

export function stripDashPrefixes(content: string): string {
  let rest = content.trimStart();
  while (/^-\s/.test(rest)) {
    const match = /^-\s+/.exec(rest);
    if (!match) break;
    rest = rest.slice(match[0].length);
  }
  return rest;
}

/** True when the line can be followed by more-indented lines. */
export function opensBlock(content: string): boolean {
  const withoutComment = content.replace(/\s+#.*$/, "").trimEnd();
  if (!withoutComment) return false;
  if (/(^|[:\-\s])[|>][+-]?\d?$/.test(withoutComment)) return true;
  const isList = /^-\s/.test(withoutComment);
  if (withoutComment === "-") return true;
  const rest = stripDashPrefixes(withoutComment);
  const colon = findMappingColon(rest);
  if (isList) return colon.index !== -1 || rest === "";
  return colon.index !== -1 && colon.spaced && colon.index === rest.length - 1;
}

function isBlockScalarHeader(content: string): boolean {
  const withoutComment = content.replace(/\s+#.*$/, "");
  return /(?:^|[:\-\s])[|>][+-]?\d?\s*$/.test(withoutComment);
}

function scanQuoted(text: string, quote: '"' | "'"): { open: boolean } {
  let i = 0;
  while (i < text.length) {
    if (quote === '"' && text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === quote) {
      if (quote === "'" && text[i + 1] === "'") {
        i += 2;
        continue;
      }
      return { open: false };
    }
    i++;
  }
  return { open: true };
}

function valueStartOffset(content: string): number {
  let rest = content.trimStart();
  let offset = content.length - rest.length;
  while (/^-\s/.test(rest)) {
    const match = /^-\s+/.exec(rest);
    if (!match) break;
    rest = rest.slice(match[0].length);
    offset += match[0].length;
  }
  const colon = findMappingColon(rest);
  if (colon.index !== -1) {
    let i = colon.index + 1;
    while (i < rest.length && (rest[i] === " " || rest[i] === "\t")) i++;
    return offset + i;
  }
  return offset;
}

function flowDelta(content: string): number {
  const cleaned = content
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/(^|\s)#.*$/, "");
  let delta = 0;
  for (const char of cleaned) {
    if (char === "[" || char === "{") delta++;
    else if (char === "]" || char === "}") delta--;
  }
  return delta;
}

interface SkipResult {
  skip: boolean[];
  quoteProblem: number | null;
  flowProblems: Problem[];
}

/**
 * Mark lines whose leading whitespace is data, not structure: block scalar
 * content, continuation of a multi-line quoted scalar, and lines inside a
 * multi-line flow collection.
 */
function markSkipped(lines: YamlLine[], unit: number): SkipResult {
  const skip = lines.map(() => false);
  let blockParent = -1;
  let quote: { char: '"' | "'"; line: number } | null = null;
  let flow = 0;
  let flowStart: number | null = null;
  const flowProblems: Problem[] = [];

  for (const line of lines) {
    const index = line.number - 1;
    const indent = expandIndent(line.indentRaw, unit).length;

    if (blockParent >= 0) {
      if (line.blank || indent > blockParent) {
        skip[index] = true;
        continue;
      }
      blockParent = -1;
    }

    if (quote) {
      skip[index] = true;
      if (!scanQuoted(line.content, quote.char).open) quote = null;
      continue;
    }

    if (flow > 0) {
      skip[index] = true;
      flow += flowDelta(line.content);
      if (flow < 0) {
        flowProblems.push({ line: line.number, message: "unexpected closing bracket" });
        flow = 0;
        flowStart = null;
      } else if (flow === 0) {
        flowStart = null;
      }
      continue;
    }

    if (line.blank || line.comment) continue;

    if (isBlockScalarHeader(line.content)) {
      blockParent = indent;
      continue;
    }

    const start = valueStartOffset(line.content);
    const char = line.content[start];
    if (char === '"' || char === "'") {
      if (scanQuoted(line.content.slice(start + 1), char).open) quote = { char, line: line.number };
    }

    const delta = flowDelta(line.content);
    if (flow === 0 && delta > 0) flowStart = line.number;
    flow += delta;
    if (flow < 0) {
      flowProblems.push({ line: line.number, message: "unexpected closing bracket" });
      flow = 0;
      flowStart = null;
    }
  }

  if (flow > 0) flowProblems.push({ line: flowStart ?? 1, message: "unclosed flow collection ([ or { is never closed)" });

  return { skip, quoteProblem: quote ? quote.line : null, flowProblems };
}

/** The most common indent step between a block opener and its first child. */
export function detectUnit(lines: YamlLine[], skip: boolean[]): number {
  const counts = new Map<number, number>();
  let previous: YamlLine | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (skip[index] || line.blank || line.comment) continue;
    const indent = expandIndent(line.indentRaw, 2).length;
    if (previous) {
      const previousIndent = expandIndent(previous.indentRaw, 2).length;
      const delta = indent - previousIndent;
      if (delta > 0 && delta <= 8 && opensBlock(previous.content)) counts.set(delta, (counts.get(delta) ?? 0) + 1);
    }
    previous = line;
  }

  let unit = 2;
  let best = 0;
  for (const [delta, count] of [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
    if (count > best) {
      unit = delta;
      best = count;
    }
  }
  return unit;
}

function mappingKey(content: string): { key: string; dashWidth: number } | null {
  const trimmed = content.trimStart();
  if (trimmed.startsWith("---") || trimmed.startsWith("...")) return null;
  let rest = trimmed;
  let dashWidth = 0;
  while (/^-\s/.test(rest)) {
    if (rest === "-") return null;
    const match = /^-\s+/.exec(rest);
    if (!match) break;
    rest = rest.slice(match[0].length);
    dashWidth += match[0].length;
  }
  if (rest.startsWith("[") || rest.startsWith("{")) return null;
  const colon = findMappingColon(rest);
  if (colon.index === -1 || !colon.spaced) return null;
  const rawKey = rest.slice(0, colon.index).trim();
  if (!rawKey) return null;
  const key = rawKey.replace(/^(['"])(.*)\1$/, "$2");
  return { key, dashWidth };
}

function shorten(text: string, max = 60): string {
  return text.length <= max ? text : `${text.slice(0, max - 3)}...`;
}

/**
 * Line-based YAML sanity fixer. It is not a YAML parser: it normalizes
 * indentation, tabs and trailing spaces, reports duplicate keys and structure
 * smells, and leaves block scalar / quoted / flow content untouched.
 */
export function analyzeYaml(input: string): AnalyzeResult {
  const lines = splitLines(input);
  const preliminary = markSkipped(lines, 2);
  const unit = detectUnit(lines, preliminary.skip);
  const { skip, quoteProblem, flowProblems } = preliminary;

  const fixes: Fix[] = [];
  const problems: Problem[] = [...flowProblems];
  if (quoteProblem !== null) problems.push({ line: quoteProblem, message: "unterminated quoted scalar" });

  const output: string[] = [];
  const stack: Array<{ source: number; canonical: number }> = [{ source: 0, canonical: 0 }];
  const scopes: Array<{ indent: number; keys: Map<string, number> }> = [];
  let previous: { indent: number; opens: boolean } | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];

    if (skip[index]) {
      output.push(line.raw + line.eol);
      continue;
    }

    if (line.blank || line.comment) {
      const raw = line.raw.replace(/[ \t]+$/, "");
      if (raw !== line.raw) fixes.push({ line: line.number, action: "trailing spaces removed" });
      output.push(raw + line.eol);
      continue;
    }

    const hadTab = line.indentRaw.includes("\t");
    const sourceIndent = expandIndent(line.indentRaw, unit).length;

    const top = stack[stack.length - 1];
    let canonical: number;
    if (sourceIndent > top.source) {
      canonical = top.canonical + unit;
      stack.push({ source: sourceIndent, canonical });
    } else {
      while (stack.length > 1 && sourceIndent < stack[stack.length - 1].source) stack.pop();
      const current = stack[stack.length - 1];
      if (sourceIndent === current.source) {
        canonical = current.canonical;
      } else {
        // A dedent that matches no open block is invalid YAML. Snap to the
        // nearest level on the unit grid instead of collapsing to the parent.
        const steps = Math.max(1, Math.round((sourceIndent - current.source) / unit));
        canonical = current.canonical + steps * unit;
        stack.push({ source: sourceIndent, canonical });
        problems.push({
          line: line.number,
          message: `indentation ${sourceIndent} does not match an open block; treated as level ${canonical}`,
        });
      }
    }

    const content = line.content.replace(/[ \t]+$/, "");
    if (content !== line.content) fixes.push({ line: line.number, action: "trailing spaces removed" });

    if (hadTab) fixes.push({ line: line.number, action: `tab indentation replaced with ${canonical} spaces` });
    else if (sourceIndent !== canonical) fixes.push({ line: line.number, action: `indentation ${sourceIndent} -> ${canonical}` });

    output.push(" ".repeat(canonical) + content + line.eol);

    if (previous && sourceIndent > previous.indent && !previous.opens) {
      problems.push({
        line: line.number,
        message: "indented under a line that does not open a block; YAML folds it into the previous value",
      });
    }

    const rest = stripDashPrefixes(content);
    const colon = findMappingColon(rest);
    if (colon.index !== -1 && !colon.spaced && /^[A-Za-z_"'][\w.\- "']*$/.test(rest.slice(0, colon.index))) {
      problems.push({
        line: line.number,
        message: `no space after ':' in "${shorten(content)}"; YAML reads it as one plain scalar`,
      });
    }
    if (/^:\s/.test(content.trimStart())) problems.push({ line: line.number, message: "mapping entry with an empty key" });

    const mapping = mappingKey(content);
    if (mapping) {
      const effective = canonical + mapping.dashWidth;
      const isList = mapping.dashWidth > 0;
      if (isList) {
        while (scopes.length > 0 && scopes[scopes.length - 1].indent >= effective) scopes.pop();
        scopes.push({ indent: effective, keys: new Map() });
      } else {
        while (scopes.length > 0 && scopes[scopes.length - 1].indent > effective) scopes.pop();
        if (scopes.length === 0 || scopes[scopes.length - 1].indent < effective) scopes.push({ indent: effective, keys: new Map() });
      }
      const scope = scopes[scopes.length - 1];
      const first = scope.keys.get(mapping.key);
      if (first !== undefined) {
        problems.push({
          line: line.number,
          message: `duplicate key "${mapping.key}" (first at line ${first}); YAML keeps the last value`,
        });
      } else {
        scope.keys.set(mapping.key, line.number);
      }
    }

    previous = { indent: sourceIndent, opens: opensBlock(content) };
  }

  problems.sort((a, b) => a.line - b.line);
  return { text: output.join(""), fixes, problems, unit };
}
