// Whole-file unified diffs for the files a proposal changes.
export function proposalPatch(sources, after) {
  return Object.entries(after).filter(([path, text]) => text !== sources[path]).map(([path, text]) => fullPatch(sources[path], text, path)).join('');
}
export function fullPatch(before, after, path) {
  const a = before.replace(/\r\n/g, '\n').split('\n'), b = after.replace(/\r\n/g, '\n').split('\n');
  if (a.at(-1) === '') a.pop();
  if (b.at(-1) === '') b.pop();
  return `--- a/${path}\n+++ b/${path}\n@@ -1,${a.length} +1,${b.length} @@\n` + a.map(x => '-' + x).join('\n') + (before.endsWith('\n') ? '\n' : '\n\ No newline at end of file\n')
    + b.map(x => '+' + x).join('\n') + (after.endsWith('\n') ? '\n' : '\n\ No newline at end of file\n');
}
