export const activeSubmission = status => ['working','creating-fork','uploading-screenshots','committing-code','creating-pr','updating-pr'].includes(status);

export function submissionScope(preview, selectedIds) {
  const selected = new Set(selectedIds);
  const encounters = preview.changes.map(change=>{
    const state = preview.states?.[change.id];
    return {id:change.id,name:state?.after?.name??state?.before?.name??change.id,
      action:change.action,retained:!selected.has(change.id)};
  });
  const panels=preview.evidence.panels;
  const reused=panels.filter(panel=>preview.reused?.[panel.id]).length;
  const files=Array.from((preview.patch??'').matchAll(/^--- a\/.+\n\+\+\+ b\/(.+)$/gm),match=>match[1]);
  return {files,encounters,retained:encounters.filter(c=>c.retained),total:panels.length,reused,uploads:panels.length-reused};
}

// Evidence placeholders only receive their final GitHub URLs during submission.
export function descriptionBody(preview, introduction) {
  if(preview.pr)return preview.body;
  return introduction.trim()+preview.body.slice(preview.introduction.trim().length);
}
