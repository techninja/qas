/**
 * Line ring buffer for stage output tails (split from run.js).
 * @module scripts/check/ringBuffer
 */
import { TAIL_LINES } from './report.js';

/**
 * Fixed-size line buffer that keeps the most recent lines of a stream.
 * Partial lines are held until a newline arrives or `lines()` is called.
 */
export class RingBuffer {
  /** @param {number} [size] */
  constructor(size = TAIL_LINES) {
    this.size = size;
    /** @type {string[]} */
    this.buf = [];
    this.partial = '';
  }

  /** @param {string} line */
  #push(line) {
    this.buf.push(line);
    if (this.buf.length > this.size) this.buf.shift();
  }

  /** @param {string} chunk */
  write(chunk) {
    const parts = (this.partial + chunk).split(/\r?\n/);
    this.partial = /** @type {string} */ (parts.pop());
    for (const p of parts) this.#push(p);
  }

  /** @returns {string[]} The buffered lines, including a trailing partial line. */
  lines() {
    const out = [...this.buf];
    if (this.partial) {
      out.push(this.partial);
      if (out.length > this.size) out.shift();
    }
    return out;
  }
}
