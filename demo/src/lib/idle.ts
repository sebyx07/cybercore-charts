/**
 * Runs work one piece at a time while the browser has nothing else to do, so
 * a page with thirty charts never blocks the main thread for longer than one.
 */

type Job = () => void | Promise<void>;

const queue: Job[] = [];
let running = false;

// One job for each idle moment: React draws what a job asked for after it returns, and two
// requests in one moment are drawn together.
async function run(): Promise<void> {
  try {
    await queue.shift()?.();
  } finally {
    running = false;
    schedule();
  }
}

function schedule(): void {
  if (running || queue.length === 0) {
    return;
  }
  running = true;
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => void run(), { timeout: 500 });
  } else {
    setTimeout(() => void run(), 16);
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
