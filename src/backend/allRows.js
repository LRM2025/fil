// PostgREST returns at most 1000 rows a request.
export const PAGE = 1000;
/** Every row of a query, page by page. `query(from, to)` builds one page,
    ordered so pages don't overlap. `ahead` pages are asked for at once (how
    many the query took last time), ten at most a round, then the next ones
    one at a time until a page isn't full. Returns { data, error } like a
    query. */
export async function allRows(query, ahead = 1) {
  const rows = [];
  const want = Math.max(1, ahead | 0);
  for (let from = 0; ; ) {
    const n = Math.max(1, Math.min(10, want - from / PAGE));
    const pages = await Promise.all(
      Array.from({ length: n }, (_, i) =>
        query(from + i * PAGE, from + (i + 1) * PAGE - 1),
      ),
    );
    for (const { data, error } of pages) {
      if (error) return { data: null, error };
      rows.push(...data);
      if (data.length < PAGE) return { data: rows, error: null };
    }
    from += n * PAGE;
  }
}
