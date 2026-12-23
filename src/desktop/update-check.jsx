/* global __AXIS_DESKTOP_VERSION__ */
import { useEffect, useState } from "react";
import { C } from "../theme.js";
import { t } from "../lib/i18n.js";
import { openExternal, IS_WEB } from "./os-window.js";
import { TYPE } from "./kit.jsx";
import { updateChecker } from "../lib/update-check.js";

// "A new version of Axis is out" — pyfa's update notice, for the desktop app. On launch, at most once a
// day, it asks GitHub for the newest desktop release (tags "desktop-X.Y.Z", prereleases included: every
// desktop build is one for now) and compares it with the version this build was made from. A newer
// one gets a card in the corner: Download opens the release page, Later hides it until the next
// launch, Skip this version stays quiet until a newer one still. Offline or any error: silence.
//
// Notify only. Installing in place is Tauri's updater plugin, which needs a signing key and a
// latest.json per release; this needs neither, and nothing here would have to change to add it.

export const APP_VERSION = typeof __AXIS_DESKTOP_VERSION__ === "string" ? __AXIS_DESKTOP_VERSION__ : "0.0.0";
// The check itself is lib/update-check.js, shared with the Android app's notice.
const checker = updateChecker({ prefix: "desktop-", checkKey: "axis_update_check", skipKey: "axis_update_skip" });

/**
 * The newest release if it is newer than this build. `force` (Settings' button) asks GitHub now and
 * ignores the skip; otherwise a day-old answer is reused and a skipped version stays quiet.
 * Returns {latest, newer} — latest may be null if GitHub has none or could not be reached.
 */
export const checkForUpdate = ({ force = false } = {}) => checker.check({ current: APP_VERSION, force });

/** The corner card. Mounted once, in the main window. */
export function UpdateBanner() {
  const [latest, setLatest] = useState(null);
  useEffect(() => {
    if (IS_WEB) return;   // a web page is the newest version on every reload
    let live = true;
    // A moment after launch, so the check never competes with the app's own loading.
    const id = setTimeout(() => {
      checkForUpdate().then(({ latest: l, newer }) => { if (live && newer) setLatest(l); }).catch(() => { /* offline: say nothing */ });
    }, 4000);
    return () => { live = false; clearTimeout(id); };
  }, []);
  if (!latest) return null;
  const btn = (primary) => ({ height: 28, padding: "0 12px", borderRadius: 6, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap",
    background: primary ? C.accent : "transparent", border: `1px solid ${primary ? C.accent : C.borderStrong}`, color: primary ? C.bg : C.text });
  return (
    <div role="status" aria-live="polite" style={{ position: "fixed", right: 16, bottom: 48, zIndex: 650, width: 320, maxWidth: "calc(100vw - 32px)",
      background: C.surface, border: `1px solid ${C.accent}`, borderRadius: 10, padding: "12px 14px", boxShadow: "0 10px 30px rgba(0,0,0,.45)" }}>
      <div style={{ fontSize: TYPE.value, color: C.text, fontWeight: 600 }}>{t("Axis {version} is out", { version: latest.version })}</div>
      <div style={{ fontSize: TYPE.small, color: C.textMid, marginTop: 3 }}>{t("You have {version}. The download page has what changed.", { version: APP_VERSION })}</div>
      <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
        <button type="button" style={btn(true)} onClick={() => { openExternal(latest.url); setLatest(null); }}>{t("Download")}</button>
        <button type="button" style={btn()} onClick={() => setLatest(null)}>{t("Later")}</button>
        <button type="button" style={{ ...btn(), border: "none", color: C.textMid }} onClick={() => { checker.skip(latest.version); setLatest(null); }}>{t("Skip this version")}</button>
      </div>
    </div>
  );
}

// The browser build's pointer to the installed app: the newest desktop release's page, or the release
// list if GitHub can't be asked.
const RELEASE_LIST = "https://github.com/rexmikakka-bit/axis/releases";
export function openDesktopDownload() {
  checkForUpdate().then(({ latest }) => openExternal(latest?.url ?? RELEASE_LIST)).catch(() => openExternal(RELEASE_LIST));
}

/**
 * The browser build's quiet note: what needs the desktop app, and a link to it. Nothing on the
 * installed app, which is the one it points at.
 */
export function DesktopAppNote({ children, style }) {
  if (!IS_WEB) return null;
  return (
    <div style={{ fontSize: TYPE.small, color: C.textMid, lineHeight: 1.45, ...style }}>
      {children}{" "}
      <button type="button" onClick={openDesktopDownload}
        style={{ border: "none", background: "none", padding: 0, color: C.accent, cursor: "pointer", font: "inherit", textDecoration: "underline" }}>
        {t("Get the desktop app")}</button>
    </div>
  );
}

/** Settings > About: the version, and a check on demand. */
export function UpdateCheckRow() {
  const [state, setState] = useState(null);   // null | "checking" | {latest, newer} | "error"
  const check = () => {
    setState("checking");
    checkForUpdate({ force: true }).then(setState).catch(() => setState("error"));
  };
  const btn = { height: 28, padding: "0 12px", borderRadius: 6, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap",
    background: C.surfaceAlt, border: `1px solid ${C.borderStrong}`, color: C.text };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "12px 0 4px" }}>
      <span style={{ fontSize: TYPE.label, color: C.text }}>{t("Version {version}", { version: APP_VERSION })}</span>
      <button type="button" style={btn} disabled={state === "checking"} onClick={check}>{state === "checking" ? t("Checking…") : t("Check for updates")}</button>
      {state === "error" && <span style={{ fontSize: TYPE.small, color: C.danger }}>{t("Couldn't reach GitHub. Try again later.")}</span>}
      {state && typeof state === "object" && (state.newer
        ? <span style={{ fontSize: TYPE.small, color: C.text }}>{t("Axis {version} is out", { version: state.latest.version })} ·{" "}
            <button type="button" onClick={() => openExternal(state.latest.url)} style={{ border: "none", background: "none", padding: 0, color: C.accent, cursor: "pointer", font: "inherit" }}>{t("Download")}</button></span>
        : <span style={{ fontSize: TYPE.small, color: C.success }}>{t("You're up to date")}</span>)}
    </div>
  );
}
