// diff-speed-01 entry: a fast drop-in for makefun-diff 1.0.0.
//
// run(input) returns makefun-diff 1.0.0's patch of input { old, new }, byte for byte, by the rule the
// reference states in its header: lines cut after every "\n" (a "\r" stays in its line; a last line with
// no "\n" is a line too, and two lines are equal only as whole code units, newline included); the common
// prefix of lines kept, then the common suffix of the rest; between them Myers's greedy search from the
// first lines, keeping on each diagonal the path reaching furthest into the old text, the deletion
// winning a tie, no edge diagonal pruned, every run of equal lines followed as far as it goes, and the
// first path to reach both ends is the script. The patch is the header line, then hunks that show up to
// 3 kept lines around each change run and merge runs at most 6 kept lines apart, each run listing its
// deletions before its insertions, and a line that ends its text without a newline written with one and
// followed by a "%" line.
//
// Where the speed comes from (all of it output-neutral):
//   - Lines are interned to small integers through one Map per case, so every comparison in the search
//     and the snakes is an integer compare, never a string compare.
//   - The Myers frontier lives in flat Int32Arrays, one per edit count d, packing each diagonal's
//     furthest old position and its chosen predecessor (deletion or insertion) into one word. No path
//     objects, no linked lists, no allocation inside the search loops.
//   - The edit script is recovered by walking the packed rows backwards from the first path that
//     reached both ends, which yields exactly the reference's runs.
//   - Nothing is cached between cases: each run() interns afresh, as the rules require.
//
// Licence: MIT (LICENSE in this repository).

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;

const KEEP = '=';
const DELETE = '-';
const INSERT = '+';

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function splitLines(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(parts[i] + '\n');
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/**
 * The edit runs of the middle slices a[ao, ao+n) and b[bo, bo+m) (interned line ids), by the search in
 * the header: [{ kind, count }] in order. kinds are KEEP / DELETE / INSERT.
 */
function middleRuns(a, ao, n, b, bo, m) {
  if (n === 0) return m === 0 ? [] : [{ kind: INSERT, count: m }];
  if (m === 0) return [{ kind: DELETE, count: n }];

  // rows[d] packs, for each diagonal k = -d, -d + 2, ..., d at index (k + d) / 2, the furthest old
  // position the level's path reaches as (x << 1) | choseInsertion; -1 marks "no path on this diagonal".
  const rows = [];
  let x = 0;
  while (x < n && x < m && a[ao + x] === b[bo + x]) x++;
  rows.push(Int32Array.of(x << 1));
  if (x >= n && x >= m) return unwind(rows, 0, 0);

  for (let d = 1; ; d++) {
    const prev = rows[d - 1];
    const row = new Int32Array(d + 1);
    rows.push(row);
    for (let k = -d; k <= d; k += 2) {
      const idx = (k + d) >> 1;
      // The deletion's predecessor is diagonal k - 1 (this row's idx - 1 in prev), the insertion's is
      // diagonal k + 1 (this row's idx in prev). A move past either text's end is no candidate.
      let byDeletion = -2;
      let byInsertion = -2;
      if (k > -d) {
        const packed = prev[idx - 1];
        if (packed >= 0 && (packed >> 1) < n) byDeletion = (packed >> 1) + 1;
      }
      if (k < d) {
        const packed = prev[idx];
        if (packed >= 0 && (packed >> 1) - (k + 1) < m) byInsertion = packed >> 1;
      }
      if (byDeletion < -1 && byInsertion < -1) {
        row[idx] = -1;
        continue;
      }
      // The candidate further into the old text, and the deletion when both reach the same point.
      const insertion = byInsertion > byDeletion;
      let mx = insertion ? byInsertion : byDeletion;
      let y = mx - k;
      while (mx < n && y < m && a[ao + mx] === b[bo + y]) {
        mx++;
        y++;
      }
      row[idx] = (mx << 1) | (insertion ? 1 : 0);
      if (mx >= n && y >= m) return unwind(rows, d, k);
    }
  }
}

/** The runs of the path the search settled on, recovered by walking the packed rows backwards. */
function unwind(rows, lastD, lastK) {
  const backwards = [];
  let k = lastK;
  let x = rows[lastD][(k + lastD) >> 1] >> 1;
  for (let d = lastD; d >= 1; d--) {
    const insertion = (rows[d][(k + d) >> 1] & 1) === 1;
    const predK = insertion ? k + 1 : k - 1;
    const predX = rows[d - 1][(predK + d - 1) >> 1] >> 1;
    const snake = x - (insertion ? predX : predX + 1);
    if (snake > 0) backwards.push({ kind: KEEP, count: snake });
    backwards.push({ kind: insertion ? INSERT : DELETE, count: 1 });
    x = predX;
    k = predK;
  }
  if (x > 0) backwards.push({ kind: KEEP, count: x });
  backwards.reverse();
  const runs = [];
  for (const seg of backwards) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === seg.kind) last.count += seg.count;
    else runs.push({ kind: seg.kind, count: seg.count });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, and "%" on its own line when it had no newline. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** makefun-diff 1.0.0's patch of input.old into input.new (the header's rule). */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const aLines = splitLines(input.old);
  const bLines = splitLines(input.new);
  const n = aLines.length;
  const m = bLines.length;

  // Intern both texts' lines through one table, so equal lines share an id and the search compares ids.
  const interned = new Map();
  let nextId = 0;
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const line = aLines[i];
    let id = interned.get(line);
    if (id === undefined) {
      id = nextId++;
      interned.set(line, id);
    }
    a[i] = id;
  }
  for (let i = 0; i < m; i++) {
    const line = bLines[i];
    let id = interned.get(line);
    if (id === undefined) {
      id = nextId++;
      interned.set(line, id);
    }
    b[i] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...middleRuns(a, prefix, n - prefix - suffix, b, prefix, m - prefix - suffix));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, aLines[at]));
  }
  return out.join('');
}
