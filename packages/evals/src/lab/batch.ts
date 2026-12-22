// Sends the lab's requests through the Message Batches API, at half the standard price.
//
// A trip is a conversation: each tool round needs the previous answer, so one trip can't be one batch request. Instead
// every trip runs at once, and their next requests are collected into one batch per round. Tools run in process in
// milliseconds, so once a batch's results are in, all the follow-ups arrive together and a short quiet period is enough
// to know the round is complete. A batch usually ends within an hour but may take 24, and a trip takes several.
import type Anthropic from "@anthropic-ai/sdk";
import type { SendMessage } from "../providers/anthropic.ts";

export const BATCH_PRICE_MULTIPLIER = 0.5;

export interface BatchOptions {
  client: Pick<Anthropic, "messages">;
  budgetUsd: number;
  /** Cost of one response at batch prices. */
  costOf: (model: string, usage: Anthropic.Usage) => number;
  log?: (line: string) => void;
  quietMs?: number;
  pollMs?: number;
}

interface Pending {
  params: Anthropic.MessageCreateParamsNonStreaming;
  resolve: (m: Anthropic.Message) => void;
  reject: (e: Error) => void;
}

export function batchSender(o: BatchOptions): SendMessage {
  let queue: Pending[] = [];
  let timer: NodeJS.Timeout | undefined;
  let round = 0;
  let spent = 0;
  let lastRound = 0;

  async function flush() {
    const batch = queue;
    queue = [];
    round++;
    try {
      // Each round re-reads more context than the one before, so the last round's cost is the least the next can be
      // expected to cost per trip. Stopping here loses the unfinished trips, but never the budget.
      if (spent + lastRound > o.budgetUsd) {
        throw new Error(
          `budget: batches so far cost $${spent.toFixed(2)}, and another round could pass $${o.budgetUsd.toFixed(2)}`,
        );
      }
      const waiting = new Map(batch.map((p, i) => [`r${round}-${i}`, p]));
      const created = await o.client.messages.batches.create({
        requests: [...waiting].map(([custom_id, p]) => ({ custom_id, params: p.params })),
      });
      o.log?.(`  batch ${created.id}: round ${round}, ${batch.length} requests`);
      let status = created.processing_status;
      while (status !== "ended") {
        await new Promise((r) => setTimeout(r, o.pollMs ?? 30_000));
        status = (await o.client.messages.batches.retrieve(created.id)).processing_status;
      }
      lastRound = 0;
      const messages: Array<[Pending, Anthropic.Message]> = [];
      for await (const line of await o.client.messages.batches.results(created.id)) {
        const p = waiting.get(line.custom_id);
        if (!p) continue;
        if (line.result.type === "succeeded") {
          waiting.delete(line.custom_id);
          lastRound += o.costOf(p.params.model, line.result.message.usage);
          messages.push([p, line.result.message]);
        } else if (line.result.type === "errored") {
          waiting.delete(line.custom_id);
          p.reject(new Error(`batch request errored: ${line.result.error.error.message}`));
        }
      }
      spent += lastRound;
      for (const [p, m] of messages) p.resolve(m);
      // Expired, cancelled or missing.
      for (const p of waiting.values()) p.reject(new Error("batch request returned no result"));
    } catch (e) {
      // Settling a promise twice does nothing, so requests already answered keep their answer.
      for (const p of batch) p.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }

  return (params) =>
    new Promise((resolve, reject) => {
      queue.push({ params, resolve, reject });
      clearTimeout(timer);
      timer = setTimeout(flush, o.quietMs ?? 1000);
    });
}
