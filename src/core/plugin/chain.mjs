import {ENUM_NAME} from './layout.mjs';

// A generic reader for the plugin's fluent area table. It knows the shape
//   ENTRY(factory(args).call(args)…, factory(args)…, …),
// and nothing about which methods exist, so a new builder method never breaks
// parsing. It never evaluates source. Every node keeps its span in the original
// text, so the writer can replace only what changed and comments survive.

/** Replace comments (and, with strings=true, string contents) by spaces, keeping offsets. */
export function maskJava(source, strings = false) {
  let out = '', mode = '', escaped = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i], next = source[i + 1];
    if (mode === 'line') { if (c === '\n') mode = ''; out += c === '\n' ? '\n' : c === '\r' ? '\r' : ' '; continue; }
    if (mode === 'block') {
      if (c === '*' && next === '/') { out += '  '; i++; mode = ''; } else out += c === '\n' || c === '\r' ? c : ' ';
      continue;
    }
    if (mode === '"' || mode === "'") {
      out += strings && c !== '\n' && c !== mode ? ' ' : c;
      if (!escaped && c === mode) mode = '';
      escaped = !escaped && c === '\\';
      continue;
    }
    if (c === '/' && next === '/') { mode = 'line'; out += '  '; i++; }
    else if (c === '/' && next === '*') { mode = 'block'; out += '  '; i++; }
    else if (c === '"' || c === "'") { mode = c; out += c; }
    else out += c;
  }
  if (mode && mode !== 'line') throw new Error('Unterminated Java comment or string.');
  return out;
}

const OPEN = '([{', CLOSE = ')]}';
function matching(mask, open) {
  let depth = 0;
  for (let i = open; i < mask.length; i++) {
    if (OPEN.includes(mask[i])) depth++;
    else if (CLOSE.includes(mask[i]) && --depth === 0) return i;
  }
  throw new Error('Unbalanced Java expression.');
}
const isSpace = c => c === ' ' || c === '\t' || c === '\n' || c === '\r';
function skip(mask, i, end) { while (i < end && isSpace(mask[i])) i++; return i; }
function identifier(mask, i) {
  const match = /^[A-Za-z_$][\w$]*/.exec(mask.slice(i, i + 200));
  return match ? match[0] : '';
}

/** Top-level comma-separated arguments of mask[start,end), with spans. */
export function argumentSpans(mask, start, end) {
  const spans = [];
  let depth = 0, from = start;
  for (let i = start; i < end; i++) {
    const c = mask[i];
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    if (depth < 0) throw new Error('Unbalanced Java expression.');
    if (c === ',' && depth === 0) { spans.push([from, i]); from = i + 1; }
  }
  if (depth) throw new Error('Unbalanced Java expression.');
  spans.push([from, end]);
  return spans.map(([s, e]) => {
    const a = skip(mask, s, e);
    let b = e;
    while (b > a && isSpace(mask[b - 1])) b--;
    return {start: a, end: b};
  }).filter((span, index, all) => span.end > span.start || all.length > 1);
}

/** One argument as data: a number, a string, a dotted constant, or opaque text. */
export function argumentValue(text) {
  const t = text.trim();
  if (/^-?\d+$/.test(t)) return {kind: 'int', value: Number(t), text: t};
  if (/^"(?:[^"\\]|\\.)*"$/.test(t)) {
    try { return {kind: 'string', value: JSON.parse(t), text: t}; } catch { return {kind: 'opaque', text: t}; }
  }
  const constant = /^([A-Z][A-Za-z0-9_]*)\.([A-Z][A-Z0-9_]*)$/.exec(t);
  if (constant) return {kind: 'constant', owner: constant[1], name: constant[2], text: t};
  return {kind: 'opaque', text: t};
}

function call(source, mask, i, end) {
  const name = identifier(mask, i);
  if (!name) return null;
  const nameEnd = i + name.length;
  const open = skip(mask, nameEnd, end);
  if (mask[open] !== '(') return null;
  const close = matching(mask, open);
  if (close >= end) throw new Error(`Unbalanced call ${name}.`);
  const args = mask.slice(open + 1, close).trim() ? argumentSpans(mask, open + 1, close) : [];
  return {
    name, start: i, end: close + 1, argsStart: open + 1, argsEnd: close,
    args: args.map(span => ({...span, text: source.slice(span.start, span.end), value: argumentValue(maskJava(source.slice(span.start, span.end)))})),
  };
}

/** factory(args).call(args)… between start and end; null when the argument is something else. */
export function parseChain(source, mask, start, end) {
  let i = skip(mask, start, end);
  const factory = call(source, mask, i, end);
  if (!factory) return null;
  const calls = [];
  i = factory.end;
  for (;;) {
    i = skip(mask, i, end);
    if (i >= end) break;
    if (mask[i] !== '.') return null;
    i = skip(mask, i + 1, end);
    const next = call(source, mask, i, end);
    if (!next) return null;
    calls.push(next);
    i = next.end;
  }
  return {start: factory.start, end: calls.at(-1)?.end ?? factory.end, factory, calls};
}

function lineStart(source, index) { return source.lastIndexOf('\n', index - 1) + 1; }

/**
 * The enum's entries with their chains and spans. `body` spans the enum's
 * constants; `terminator` is the offset of the `;` that ends them.
 */
export function parseTable(source) {
  if (typeof source !== 'string') throw new Error('Plugin source is missing. Sync the plugin.');
  const mask = maskJava(source, true);
  const header = new RegExp(`\\benum\\s+${ENUM_NAME}\\s*\\{`).exec(mask);
  if (!header) throw new Error(`Expected enum ${ENUM_NAME}. The plugin's area table may have moved.`);
  const bodyStart = header.index + header[0].length;
  let terminator = -1, depth = 0;
  for (let i = bodyStart; i < mask.length; i++) {
    const c = mask[i];
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth--;
    else if (c === ';' && depth === 0) { terminator = i; break; }
  }
  if (terminator < 0) throw new Error('Missing end of the area table.');
  const entries = [];
  for (const span of argumentSpans(mask, bodyStart, terminator)) {
    if (span.end <= span.start) continue;
    const id = identifier(mask, span.start);
    if (!/^[A-Z][A-Z0-9_]*$/.test(id)) throw new Error(`Unsupported area table entry near offset ${span.start}.`);
    const open = skip(mask, span.start + id.length, span.end);
    if (mask[open] !== '(') throw new Error(`Area ${id} has no arguments.`);
    const close = matching(mask, open);
    if (close !== span.end - 1) throw new Error(`Unsupported syntax after area ${id}.`);
    const chains = argumentSpans(mask, open + 1, close).map(arg => parseChain(source, mask, arg.start, arg.end) ?? {opaque: true, start: arg.start, end: arg.end, text: source.slice(arg.start, arg.end)});
    entries.push({id, start: span.start, end: span.end, raw: source.slice(span.start, span.end), chains, argsStart: open + 1, argsEnd: close, lineStart: lineStart(source, span.start)});
  }
  if (!entries.length) throw new Error('The area table has no entries.');
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const indent = /^([\t ]+)[A-Z]/m.exec(source.slice(bodyStart, terminator))?.[1] ?? '\t';
  return {entries, bodyStart, terminator, eol, indent, mask, constants: parseConstants(source, mask), imports: parseImports(mask)};
}

/** `static final int[] NAME = {…};` arrays in any nested class, for display and validation. */
export function parseConstants(source, mask = maskJava(source, true)) {
  const result = {};
  const pattern = /static\s+final\s+int\s*\[\]\s+([A-Z][A-Z0-9_]*)\s*=\s*/g;
  let match;
  while ((match = pattern.exec(mask))) {
    const at = match.index + match[0].length;
    if (mask[at] === '{') {
      const close = matching(mask, at);
      const values = mask.slice(at + 1, close).trim() ? argumentSpans(mask, at + 1, close).map(span => argumentValue(maskJava(source.slice(span.start, span.end)))) : [];
      result[match[1]] = {values};
    } else result[match[1]] = {opaque: true};
  }
  return result;
}

export function parseImports(mask) {
  const result = [];
  const pattern = /^import\s+(static\s+)?([\w.]+(?:\.\*)?)\s*;/gm;
  let match;
  while ((match = pattern.exec(mask))) result.push({path: match[2], isStatic: !!match[1], end: match.index + match[0].length});
  return result;
}

/** Parse a single entry's text, as stored in drafts and proposals. */
export function parseEntry(raw) {
  const table = parseTable(`enum ${ENUM_NAME} {\n${raw};\n}`);
  if (table.entries.length !== 1) throw new Error('Expected a single area table entry.');
  return table.entries[0];
}
