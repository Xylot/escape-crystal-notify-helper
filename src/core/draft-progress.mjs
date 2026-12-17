import {guidedSteps,stepDone} from './questions.mjs';
import {changedSections} from './drafts.mjs';

export function draftProgress(draft, savedStep) {
  const editing = !!draft.baseRaw && draft.editFlow !== 'fresh';
  const steps = guidedSteps(draft).filter(step => step !== 'review');
  if (editing && !steps.includes('details')) steps.push('details');
  const marked = editing ? changedSections(draft) : steps.filter(step => stepDone(step,draft));
  const first = editing ? 'overview' : steps.find(step => !marked.includes(step)) ?? 'review';
  const resume = steps.includes(savedStep) || savedStep === 'review' || (editing && savedStep === 'overview') ? savedStep : first;
  return {steps, marked, editing, resume};
}

export function draftStatus(draft, problem) {
  if (draft.needsReview) return 'Needs review';
  if (!problem) return 'Ready';
  const {editing,steps,marked} = draftProgress(draft);
  return !editing && steps.some(step => !marked.includes(step)) ? 'In progress' : 'Needs review';
}
