/** Interaction-latency budget rows for the browser perf harness. */
import * as B from './perfBudgets.js';

const column = (list, key) =>
  list.map((record) => record[key]).filter((value) => value !== null && value !== undefined);

/** Convert raw selection, Trap, and Slingshot trials into budget rows. */
export function latencyBudgetRows(latency) {
  return [
    B.checkLatency(
      'select',
      'Selection: tap → drawn',
      'frames',
      1,
      column(latency.select, 'frames'),
      column(latency.select, 'ms'),
    ),
    B.checkLatency(
      'trap.command',
      'Trap: drag → trap Command posted',
      'ms',
      B.FRAME_MS,
      column(latency.trap, 'cmdMs'),
    ),
    B.checkLatency(
      'trap.drawn',
      'Trap: drag → drawn with the Trap applied',
      'frames',
      1,
      column(latency.trap, 'frames'),
      column(latency.trap, 'ms'),
    ),
    B.checkLatency(
      'aim',
      'Slingshot: long-press → aim drawn',
      'frames',
      1,
      column(latency.aim, 'frames'),
      column(latency.aim, 'ms'),
    ),
  ];
}
