/**
 * Runs work one piece at a time while the browser has nothing else to do, so
 * a page with thirty charts never blocks the main thread for longer than one.
 */

type Job = () => void;

const queue: Job[] = [];
let scheduled = false;

function schedule(): void {
  if (scheduled || queue.length === 0) {
    return;
  }
  scheduled = true;
  const run = (deadline?: IdleDeadline) => {
    scheduled = false;
    do {
      queue.shift()?.();
    } while (deadline && queue.length > 0 && deadline.timeRemaining() > 12);
    schedule();
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 500 });
  } else {
    setTimeout(run, 16);
  }
}

/** Queues a job; the returned function takes it out again if it has not run. */
export function whenIdle(job: Job): () => void {
  queue.push(job);
  schedule();
  return () => {
    const index = queue.indexOf(job);
    if (index !== -1) {
      queue.splice(index, 1);
    }
  };
}
