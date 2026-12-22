// Runs jobs with a concurrency limit and stops starting new ones at the budget.
// Shared by the evals runner and the agent shopper lab.

export interface PoolOptions<J> {
  jobs: J[];
  concurrency: number;
  /** Does one job and returns what it cost in USD, or null when it recorded no usage. */
  run: (job: J) => Promise<number | null>;
  /** Stop starting jobs once recorded cost reaches this. Jobs already in flight finish. */
  budgetUsd?: number;
  /**
   * Also stop when the jobs in flight plus one more, each costing as much as the dearest job so far, could pass the
   * budget. Aims to end under the budget instead of just over it.
   */
  reserve?: boolean;
  onProgress?: (done: number, total: number) => void;
}

export interface PoolResult {
  /** Why the run stopped before every job ran, or null if it completed. */
  stopped_early: string | null;
  spent_usd: number;
}

export async function runPool<J>(o: PoolOptions<J>): Promise<PoolResult> {
  let next = 0;
  let done = 0;
  let inFlight = 0;
  let spent = 0;
  let dearest = 0;
  let stopped: string | null = null;
  async function worker() {
    while (next < o.jobs.length && stopped === null) {
      if (o.reserve && o.budgetUsd !== undefined && spent + dearest * (inFlight + 1) > o.budgetUsd) {
        stopped = `Recorded usage cost $${spent.toFixed(2)}, and another run could have passed the $${o.budgetUsd.toFixed(2)} budget; no further runs were started.`;
        break;
      }
      const job = o.jobs[next++] as J;
      inFlight++;
      const cost = await o.run(job);
      inFlight--;
      if (cost !== null) {
        spent += cost;
        dearest = Math.max(dearest, cost);
        if (o.budgetUsd !== undefined && spent >= o.budgetUsd && stopped === null) {
          stopped = `Recorded usage cost $${spent.toFixed(2)}, reaching the $${o.budgetUsd.toFixed(2)} budget; no further runs were started.`;
        }
      }
      o.onProgress?.(++done, o.jobs.length);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency) }, worker));
  return { stopped_early: stopped, spent_usd: spent };
}
