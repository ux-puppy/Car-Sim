export const INTERACTION_PREVIEW_MS = 100;

let interactionDepth = 0;
let pendingCommit: (() => void) | null = null;
let rafId = 0;
let previewTimeoutId = 0;

function runPendingCommit() {
  const run = pendingCommit;
  pendingCommit = null;
  run?.();
}

function scheduleInteractionPreviewCommit() {
  if (previewTimeoutId !== 0) return;
  previewTimeoutId = window.setTimeout(() => {
    previewTimeoutId = 0;
    runPendingCommit();
    if (interactionDepth > 0 && pendingCommit != null) {
      scheduleInteractionPreviewCommit();
    }
  }, INTERACTION_PREVIEW_MS);
}

export function scheduleCoalescedCommit(fn: () => void) {
  pendingCommit = fn;
  if (interactionDepth > 0) {
    scheduleInteractionPreviewCommit();
    return;
  }
  if (rafId !== 0) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    runPendingCommit();
  });
}

export function flushCoalescedCommit() {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (previewTimeoutId !== 0) {
    clearTimeout(previewTimeoutId);
    previewTimeoutId = 0;
  }
  runPendingCommit();
}

export function beginCoalescedInteraction() {
  interactionDepth += 1;
}

export function endCoalescedInteraction(finalFn?: () => void) {
  flushCoalescedCommit();
  finalFn?.();
  interactionDepth = Math.max(0, interactionDepth - 1);
}