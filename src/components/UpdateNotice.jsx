import { useEffect, useState } from "react";
import { C } from "../theme.js";
import { t } from "../lib/i18n.js";
import { appVersion } from "../lib/app-version.js";
import { updateChecker } from "../lib/update-check.js";
import { openUrl } from "./settings.jsx";

// "Axis X is out" on Android, as the desktop's corner card (desktop/update-check.jsx): the APK is
// installed by hand from GitHub, so nothing else tells an Android user a new build exists. Android
// only — iOS updates through the App Store / TestFlight, and the browser build is always current.
// Styled as App.jsx's floating banner (the "Imported …" notice), with the desktop card's three choices.

const checker = updateChecker({ prefix: "android-", checkKey: "axis_update_check_android", skipKey: "axis_update_skip_android" });

export function UpdateNotice() {
  const [state, setState] = useState(null);   // {latest, current}
  useEffect(() => {
    if (window.Capacitor?.getPlatform?.() !== "android") return;
    let live = true;
    // A moment after launch, so the check never competes with the app's own loading.
    const id = setTimeout(async () => {
      try {
        const current = (await appVersion()).split(" ")[0];   // "1.28.13 Android"
        const { latest, newer } = await checker.check({ current });
        if (live && newer) setState({ latest, current });
      } catch { /* offline: say nothing */ }
    }, 4000);
    return () => { live = false; clearTimeout(id); };
  }, []);
  if (!state) return null;
  const { latest, current } = state;
  const btn = (primary) => ({ height: 32, padding: "0 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
    background: primary ? C.accent : "transparent", border: primary ? "none" : `1px solid ${C.border}`, color: primary ? "#0e0e10" : C.text });
  return (
    <div role="status" aria-live="polite" style={{ position: "fixed", top: "calc(12px + env(safe-area-inset-top, 0px))", left: "50%", transform: "translateX(-50%)",
      zIndex: 300, width: 340, maxWidth: "calc(100% - 24px)", boxSizing: "border-box", background: C.surfaceAlt, border: `1px solid ${C.accent}`,
      borderRadius: 10, padding: "12px 14px", boxShadow: "0 6px 20px rgba(0,0,0,.35)" }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{t("Axis {version} is out", { version: latest.version })}</div>
      <div style={{ fontSize: 12, color: C.textMid, marginTop: 3 }}>{t("You have {version}. The download page has what changed.", { version: current })}</div>
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <button type="button" style={btn(true)} onClick={() => { openUrl(latest.url); setState(null); }}>{t("Download")}</button>
        <button type="button" style={btn()} onClick={() => setState(null)}>{t("Later")}</button>
        <button type="button" style={{ ...btn(), border: "none", color: C.textMid }} onClick={() => { checker.skip(latest.version); setState(null); }}>{t("Skip this version")}</button>
      </div>
    </div>
  );
}
