// "A new version of Axis is out": the check behind the desktop's corner card and the Android app's
// notice. On launch, at most once a day, it asks GitHub for the newest release whose tag is
// `<prefix>X.Y.Z` ("desktop-" or "android-"; prereleases count, drafts don't) and compares it with
// the version that is running. Offline or any error: the caller says nothing.
//
// Notify only, on both: the user downloads and installs it themselves. React-free, so the regression
// suite pins the comparison and the tag matching.

const RELEASES = "https://api.github.com/repos/rexmikakka-bit/axis/releases?per_page=30";
const DAY = 24 * 60 * 60 * 1000;

const parse = (v) => (String(v).match(/^(\d+)\.(\d+)\.(\d+)$/) ?? []).slice(1).map(Number);
/** 1 if a is newer than b, -1 if older, 0 if the same (or either is unreadable). */
export function compareVersions(a, b) {
  const x = parse(a), y = parse(b);
  if (x.length !== 3 || y.length !== 3) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

/** The newest `<prefix>X.Y.Z` release in a GitHub releases list, {version, url}, or null. */
export function newestRelease(releases, prefix) {
  let best = null;
  for (const r of releases ?? []) {
    const tag = r?.tag_name ?? "";
    if (!tag.startsWith(prefix) || r.draft) continue;
    const v = tag.slice(prefix.length);
    if (parse(v).length !== 3) continue;
    if (!best || compareVersions(v, best.version) > 0) best = { version: v, url: r.html_url };
  }
  return best;
}

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not remembered */ } };

/**
 * A checker for one platform: `prefix` is its tag prefix, `checkKey`/`skipKey` its localStorage keys
 * ({at, latest} — the last answer and when; a version the user said to skip).
 *
 * check({current, force}) → {latest, newer}. `force` (a Settings button) asks GitHub now and ignores
 * the skip; otherwise a day-old answer is reused and a skipped version stays quiet. Throws on a
 * network error. skip(version) remembers a version not to mention again.
 */
export function updateChecker({ prefix, checkKey, skipKey }) {
  return {
    async check({ current, force = false } = {}) {
      const saved = read(checkKey);
      let latest = saved?.latest ?? null;
      if (force || !saved || !(Date.now() - saved.at < DAY)) {
        const res = await fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
        if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
        latest = newestRelease(await res.json(), prefix);
        write(checkKey, { at: Date.now(), latest });
      }
      const newer = !!latest && compareVersions(latest.version, current) > 0 && (force || read(skipKey) !== latest.version);
      return { latest, newer };
    },
    skip(version) { write(skipKey, version); },
  };
}
