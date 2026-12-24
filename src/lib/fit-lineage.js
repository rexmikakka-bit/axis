// Fit lineage: which saved fit a fit was forked from.
//
// A fork records its parent as `forkOf`, the parent's `uid`. Neither of the fit's other identities
// can carry that link: the NAME is renamed by the user and suffixed by a backup merge, and the
// numeric `id` is reallocated by every merge (backup-io.js mergeFitsDB) and has collided before. The
// uid is a random string that nothing rewrites, so it survives renames, restores and merges, because
// all of those copy the fit record whole.
//
// Both fields are optional and additive. A fit saved before this existed has no uid; it gets one the
// first time it is forked from. Old builds ignore both, so no storage migration is needed.
//
// Lineage is within one hull: a fork is a copy of a fit of the same ship, and a fit library is keyed
// per hull. A `forkOf` that resolves to no fit on that hull (the parent was deleted on a build that
// predates this, or never came along in an import) is simply a root.
//
// React-free, so the regression suite pins it.

export function newFitUid() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * A fork of `src` with `fields` ({id, name, modified}) over it: a deep copy, so editing it never
 * edits the fit it came from, with a uid of its own and `forkOf` naming the parent. A parent saved
 * before lineage existed has no uid yet, so one is minted here and applyFork gives it to the parent.
 *
 * Split from applyFork because it is the RANDOM half: call it once, outside any state updater (which
 * StrictMode runs twice), and hand the same fork to both the updater and whatever opens it.
 */
export function makeFork(src, fields) {
  return { ...structuredClone(src), ...fields, uid: newFitUid(), forkOf: src.uid ?? newFitUid() };
}

/**
 * A plain copy of `src` with `fields` over it: a deep copy with no lineage, so it is a root of its
 * own and never nests under (or claims the identity of) the fit it was copied from. Fork is the
 * separate action that records the parent.
 */
export function makeCopy(src, fields) {
  const { uid: _uid, forkOf: _forkOf, ...rest } = structuredClone(src);
  return { ...rest, ...fields };
}

/**
 * The fit library with `fork` (from makeFork) added after `src` on `ship`, and `src` given the uid
 * the fork names if it had none. Deterministic, so it is safe inside a state updater. The hull array
 * is replaced rather than edited, which is what the library's change detection keys on.
 */
export function applyFork(fitsDB, ship, src, fork) {
  const hull = fitsDB[ship] ?? [];
  const named = src.uid ? hull : hull.map(f => (f.id === src.id && f.name === src.name && !f.uid ? { ...f, uid: fork.forkOf } : f));
  return { ...fitsDB, [ship]: [...named, fork] };
}

/** The fit `fit` was forked from, among `fits` (one hull's list), or null. */
export function parentOf(fits, fit) {
  if (!fit?.forkOf) return null;
  return (fits ?? []).find(f => f.uid === fit.forkOf && f !== fit) ?? null;
}

/**
 * One hull's fits as families: each root in the list's own order, followed by its forks (depth 1),
 * their forks (depth 2) and so on, siblings kept in list order. [{fit, depth}].
 *
 * Total: a fit whose parent is missing is a root, and a cycle (two fits that somehow name each other,
 * say after a uid collision) cannot hide or repeat a fit. Every fit appears exactly once.
 */
export function familyOrder(fits) {
  const list = fits ?? [];
  const byUid = new Map();
  for (const f of list) if (f.uid && !byUid.has(f.uid)) byUid.set(f.uid, f);
  const parent = (f) => (f.forkOf ? byUid.get(f.forkOf) : null);
  const kids = new Map();
  const roots = [];
  for (const f of list) {
    const p = parent(f);
    if (p && p !== f) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(f); }
    else roots.push(f);
  }
  const out = [], seen = new Set();
  const walk = (f, depth) => {
    if (seen.has(f)) return;
    seen.add(f); out.push({ fit: f, depth });
    for (const k of kids.get(f) ?? []) walk(k, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  // Anything a cycle kept out of reach of every root: shown flat rather than lost.
  for (const f of list) if (!seen.has(f)) walk(f, 0);
  return out;
}

/**
 * One hull's fits with the fork `fit` PROMOTED over its parent: it takes the parent's place (the
 * parent's own parent, or the root, and its spot in the list), the parent becomes its fork, and the
 * parent's other forks move under it. The fork's own forks stay with it. Promoting the old parent
 * straight back puts it back on top, but not exactly as before: the forks follow whoever is head, so
 * the promoted fit's own forks end up under the old parent too. Unchanged list when `fit` has no
 * parent here.
 */
export function promoteFork(fits, fit) {
  const list = fits ?? [];
  const me = list.find(f => f.id === fit.id) ?? fit;
  const parent = parentOf(list, me);
  if (!parent || !me.uid) return list;
  const iMe = list.indexOf(me), iParent = list.indexOf(parent);
  const out = list.map(f => {
    if (f === me) {
      const { forkOf: _old, ...rest } = me;
      return parent.forkOf ? { ...rest, forkOf: parent.forkOf } : rest;
    }
    if (f === parent) return { ...parent, forkOf: me.uid };
    if (f.forkOf === parent.uid) return { ...f, forkOf: me.uid };
    return f;
  });
  // Swapped in the list as well, so a root's family keeps the position in the hull list it had.
  [out[iMe], out[iParent]] = [out[iParent], out[iMe]];
  return out;
}

/**
 * One hull's fits as collapsible families: [{root, forks: [{fit, parent}]}]. Every descendant of a
 * root is listed FLAT under it (forks of forks included, parent before child), so the list steps in
 * one level however deep a family goes; `parent` is what a row names when it is not the root.
 */
export function families(fits) {
  const list = fits ?? [];
  const out = [];
  for (const { fit, depth } of familyOrder(list)) {
    if (depth === 0 || !out.length) out.push({ root: fit, forks: [] });
    else out[out.length - 1].forks.push({ fit, parent: parentOf(list, fit) });
  }
  return out;
}

/**
 * What a search shows of one family, given which fits matched: a matching fit pulls in every fork
 * below it, and a matching fork brings its root along as context (`rootDim`, since the root itself
 * did not match). Forks unrelated to any hit stay out. null when nothing in the family matched.
 */
export function searchFamily(family, isHit) {
  const rootHit = !!isHit(family.root);
  const shown = new Set(rootHit ? [family.root] : []);
  const forks = [];
  for (const x of family.forks) {
    if (isHit(x.fit) || shown.has(x.parent)) { shown.add(x.fit); forks.push(x); }
  }
  if (!rootHit && !forks.length) return null;
  return { root: family.root, rootDim: !rootHit, forks };
}

/**
 * One hull's fits after `deleted` is removed, its forks re-pointed at its own parent (or made roots),
 * so deleting the middle of a family never strands the rest of it.
 */
export function withoutFit(fits, gone) {
  // The record as the library holds it: a caller's copy can predate the uid a fork gave it.
  const deleted = (fits ?? []).find(f => f.id === gone.id) ?? gone;
  const rest = (fits ?? []).filter(f => f.id !== deleted.id);
  if (!deleted.uid) return rest;
  return rest.map(f => {
    if (f.forkOf !== deleted.uid) return f;
    if (deleted.forkOf) return { ...f, forkOf: deleted.forkOf };
    const { forkOf: _gone, ...root } = f;
    return root;
  });
}
