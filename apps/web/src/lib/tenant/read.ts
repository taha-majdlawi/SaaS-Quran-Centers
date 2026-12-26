interface Result {
  data: unknown;
  error: { code?: string; message: string } | null;
}

/** .single() found no row: an answer, not a failure. */
const NO_ROW = 'PGRST116';

/**
 * A read that decides whether a page exists or who may open it. When the database does not answer
 * (a dropped connection, a timeout), "no data" would look like "no such center" and show a 404 on
 * a center that is there. So a failure is tried once more, then thrown: the error screen offers to
 * retry, and the reason is in the error log (instrumentation.ts).
 */
export async function readOrThrow<R extends Result>(what: string, read: () => PromiseLike<R>, waitMs = 300): Promise<R['data']> {
  let r = await read();
  if (r.error && r.error.code !== NO_ROW) {
    await new Promise((done) => setTimeout(done, waitMs));
    r = await read();
  }
  if (r.error && r.error.code !== NO_ROW) throw new Error(`${what} could not be read: ${r.error.code ?? ''} ${r.error.message}`.slice(0, 300));
  return r.data;
}
