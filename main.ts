import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const indir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outdir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(indir).find(f => f.endsWith('.in'));
const buf = readFileSync(join(indir, name));
const n = buf.length;
// custom open-addressing table over byte ranges; no string alloc per occurrence.
// Distinct words are at most ~(n+1)/2 (a letter plus a separator each), and
// far fewer in practice, so cap >= n/2 keeps the load low without paying to
// zero an oversized table; the grow guard below covers pathological inputs.
let cap = 16384;
while (cap * 2 < n && cap < 262144) cap <<= 1;
let mask = cap - 1;
let offs = new Int32Array(cap).fill(-1);
let lens = new Int32Array(cap);
let cnts = new Int32Array(cap);
let occupied = new Int32Array(cap);
let nOcc = 0;
function grow() {
  const oldOffs = offs, oldLens = lens, oldCnts = cnts, oldOcc = occupied, oldN = nOcc;
  cap <<= 1; mask = cap - 1;
  offs = new Int32Array(cap).fill(-1); lens = new Int32Array(cap);
  cnts = new Int32Array(cap); occupied = new Int32Array(cap); nOcc = 0;
  for (let j = 0; j < oldN; j++) {
    const s = oldOcc[j], o = oldOffs[s], len = oldLens[s];
    let h = 0;
    for (let k = 0; k < len; k++) h = (h * 31 + buf[o + k]) | 0;
    let x = h ^ (h >>> 16); x = Math.imul(x, 2246822519); x ^= x >>> 13;
    let idx = (x >>> 0) & mask;
    while (offs[idx] !== -1) idx = (idx + 1) & mask;
    offs[idx] = o; lens[idx] = len; cnts[idx] = oldCnts[s];
    occupied[nOcc++] = idx;
  }
}
let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let h = 0;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = (h * 31 + c) | 0;
    i++;
  }
  const len = i - start;
  let x = h ^ (h >>> 16); x = Math.imul(x, 2246822519); x ^= x >>> 13;
  let idx = (x >>> 0) & mask;
  while (true) {
    const o = offs[idx];
    if (o === -1) {
      offs[idx] = start; lens[idx] = len; cnts[idx] = 1;
      occupied[nOcc++] = idx;
      if (nOcc * 4 > cap * 3) grow();
      break;
    }
    if (lens[idx] === len) {
      let same = true;
      for (let k = len - 1; k >= 0; k--) if (buf[o + k] !== buf[start + k]) { same = false; break; }
      if (same) { cnts[idx]++; break; }
    }
    idx = (idx + 1) & mask;
  }
}
// top 10: count desc, then byte-lexicographic asc
function lexLess(aOff, aLen, bOff, bLen) {
  const m = aLen < bLen ? aLen : bLen;
  for (let k = 0; k < m; k++) {
    const d = buf[aOff + k] - buf[bOff + k];
    if (d) return d < 0;
  }
  return aLen < bLen;
}
const top = []; // slot indices, best first, at most 10
for (let j = 0; j < nOcc; j++) {
  const idx = occupied[j];
  const c = cnts[idx];
  if (top.length === 10) {
    const last = top[9];
    if (c < cnts[last]) continue;
    if (c === cnts[last] && !lexLess(offs[idx], lens[idx], offs[last], lens[last])) continue;
  }
  let pos = top.length < 10 ? top.length : 9;
  while (pos > 0) {
    const p = top[pos - 1];
    if (cnts[p] > c) break;
    if (cnts[p] === c && lexLess(offs[p], lens[p], offs[idx], lens[idx])) break;
    top[pos] = p;
    pos--;
  }
  top[pos] = idx;
}
mkdirSync(outdir, { recursive: true });
writeFileSync(join(outdir, name.slice(0, -3) + '.out'),
  top.map(idx => buf.toString('latin1', offs[idx], offs[idx] + lens[idx]) + ' ' + cnts[idx]).join('\n') + (top.length ? '\n' : ''));
