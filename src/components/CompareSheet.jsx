// Compare two saved fits: the open one against any other (its parent by default, when it is a fork).
// The data is lib/fit-compare.js; this is the sheet, built like TagSheet (same frame, grabber, close).
//
// Rows read "other → this": the fit you picked to compare against on the left, the open fit on the
// right, and the change between them. Green/red says whether the open fit is BETTER on that stat,
// whichever way the number moved, from each stat's own direction (a smaller signature is green).
import { useMemo, useState } from "react";
import { C } from "../theme.js";
import { haptic } from "../lib/core.js";
import { t } from "../lib/i18n.js";
import { fmtResource } from "../lib/fmt.js";
import { savedFitStats, statSections, loadoutDiff } from "../lib/fit-compare.js";
import { parentOf } from "../lib/fit-lineage.js";
import { useSheetDrag, sheetTransform, SheetGrabber, SHEET_EXIT_MS } from "../lib/use-sheet-drag.jsx";

// Labels live here rather than in the lib so the i18n check sees every one of them as a literal.
const statLabel = (k) => ({
  dps: t("DPS"), volley: t("Volley"), ehp: t("EHP"), cap: t("Capacitor"), speed: t("Max speed"),
  align: t("Align time"), sig: t("Signature radius"), lock: t("Lock range"),
  wdps: t("Weapon DPS"), ddps: t("Drone DPS"), fdps: t("Fighter DPS"), wvol: t("Weapon volley"),
  shieldEHP: t("Shield EHP"), armorEHP: t("Armor EHP"), hullEHP: t("Hull EHP"),
  "shield.em": t("Shield EM"), "shield.th": t("Shield Thermal"), "shield.kin": t("Shield Kinetic"), "shield.exp": t("Shield Explosive"),
  "armor.em": t("Armor EM"), "armor.th": t("Armor Thermal"), "armor.kin": t("Armor Kinetic"), "armor.exp": t("Armor Explosive"),
  "hull.em": t("Hull EM"), "hull.th": t("Hull Thermal"), "hull.kin": t("Hull Kinetic"), "hull.exp": t("Hull Explosive"),
  shieldRep: t("Shield repair"), armorRep: t("Armor repair"), passive: t("Passive shield regen"),
  capCapacity: t("Capacity"), capRecharge: t("Recharge time"),
  baseSpeed: t("Speed (no prop)"), warp: t("Warp speed"), mass: t("Mass"),
  scanRes: t("Scan resolution"), targets: t("Max targets"), sensor: t("Sensor strength"),
  cpuFree: t("CPU left"), pgFree: t("Powergrid left"), calFree: t("Calibration left"), cargo: t("Cargo capacity"),
}[k] ?? k);
const sectionLabel = (k) => ({
  headline: t("Headline"), offense: t("Offense"), defense: t("Defense"), capacitor: t("Capacitor"),
  navigation: t("Navigation"), targeting: t("Targeting"), fitting: t("Fitting"),
  high: t("High slots"), mid: t("Mid slots"), low: t("Low slots"), rigs: t("Rigs"), subsystems: t("Subsystems"),
  services: t("Services"), drones: t("Drones"), fighters: t("Fighters"), implants: t("Implants"), boosters: t("Boosters"),
}[k] ?? k);
const groupKeyOfLabel = { "High slots": "high", "Mid slots": "mid", "Low slots": "low", Rigs: "rigs", Subsystems: "subsystems",
  Services: "services", Drones: "drones", Fighters: "fighters", Implants: "implants", Boosters: "boosters" };

const UNIT = { km: " km", pct: "%", ms: " m/s", s: " s", m: " m", gj: " GJ", eps: " EHP/s", hps: " HP/s", aus: " AU/s", kg: " kg", mm: " mm", tf: " tf", mw: " MW", m3: " m³" };
function fmtVal(v, fmt) {
  if (v == null) return "–";
  if (fmt === "pct") return `${v.toFixed(1)}%`;
  if (fmt === "s") return `${v < 100 ? v.toFixed(2) : fmtResource(v, 3)} s`;
  if (fmt === "aus") return `${v.toFixed(2)} AU/s`;
  return fmtResource(v, v >= 1000 ? 4 : 3) + (UNIT[fmt] ?? "");
}
function fmtDelta(a, b, fmt) {
  const d = b - a;
  const sign = d > 0 ? "+" : "−";
  const abs = Math.abs(d);
  if (fmt === "pct") return `${sign}${abs.toFixed(1)}`;
  if (fmt === "s") return `${sign}${abs < 100 ? abs.toFixed(2) : fmtResource(abs, 3)}`;
  if (fmt === "aus") return `${sign}${abs.toFixed(2)}`;
  return `${sign}${fmtResource(abs, 3)}`;
}
function fmtCap(o) {
  if (!o) return "–";
  if (o.stable) return t("Stable {pct}%", { pct: Math.round((o.level ?? 1) * 100) });
  const s = Math.round(o.time ?? 0);
  return t("Lasts {time}", { time: s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s` });
}

/** The fit to compare against when the sheet opens: the parent, else a fork, else another fit of the hull. */
export function defaultCompareTarget(fitsDB, ship, fit) {
  const hull = fitsDB?.[ship] ?? [];
  const parent = parentOf(hull, fit);
  if (parent) return { ship, id: parent.id };
  const fork = fit?.uid ? hull.find(f => f.forkOf === fit.uid) : null;
  if (fork) return { ship, id: fork.id };
  const other = hull.find(f => f.id !== fit?.id);
  return other ? { ship, id: other.id } : null;
}

export function CompareSheet({ ship, fit, fitsDB, sourceSkills, factorInReload, initialOther, onPromote, onClose, dialog = false }) {
  const sheet = useSheetDrag(onClose);
  const [otherRef, setOtherRef] = useState(initialOther);
  const [tab, setTab] = useState("stats");
  const [picking, setPicking] = useState(!initialOther);
  const [query, setQuery] = useState("");
  const [openSecs, setOpenSecs] = useState({});
  const other = otherRef ? (fitsDB[otherRef.ship] ?? []).find(f => f.id === otherRef.id) : null;

  const csThis = useMemo(() => savedFitStats(ship, fit, sourceSkills(fit), { factorInReload }), [ship, fit, sourceSkills, factorInReload]);
  const csOther = useMemo(() => other ? savedFitStats(otherRef.ship, other, sourceSkills(other), { factorInReload }) : null,
    [otherRef, other, sourceSkills, factorInReload]);
  const stats = useMemo(() => statSections(csOther, csThis), [csOther, csThis]);
  const loadout = useMemo(() => other ? loadoutDiff(other, fit) : null, [other, fit]);

  // A fork and its parent, either way round: the one action that only makes sense here.
  const hull = fitsDB[ship] ?? [];
  const promotable = other && otherRef.ship === ship
    ? (parentOf(hull, fit)?.id === other.id ? fit : parentOf(hull, other)?.id === fit.id ? other : null) : null;
  const promoteOver = promotable ? parentOf(hull, promotable) : null;

  const pilotOf = f => f?.slots?.pilot ?? null;
  const notes = [
    other && otherRef.ship !== ship && t("Different hulls: {a} vs {b}", { a: otherRef.ship, b: ship }),
    other && pilotOf(other) !== pilotOf(fit) && t("These fits use different pilots, so skill differences show up as stat differences."),
  ].filter(Boolean);

  // The picker: this hull's fits first, then every other fit a search finds.
  const q = query.trim().toLowerCase();
  const candidates = useMemo(() => {
    const out = [];
    for (const f of hull) if (f.id !== fit.id && (!q || f.name.toLowerCase().includes(q))) out.push({ ship, fit: f });
    if (q.length > 1) for (const [sh, list] of Object.entries(fitsDB)) {
      if (sh === ship) continue;
      for (const f of list) if (f.name.toLowerCase().includes(q) || sh.toLowerCase().includes(q)) out.push({ ship: sh, fit: f });
    }
    return out.slice(0, 60);
  }, [hull, fitsDB, ship, fit.id, q]);

  const tabBtn = (k, label) => (
    <button key={k} onClick={() => { haptic("light"); setTab(k); }} className="press"
      style={{ flex: 1, padding: "7px 0", fontSize: 12, fontWeight: 700, cursor: "pointer", border: "none", borderRadius: 6,
        background: tab === k ? C.accentLight : "transparent", color: tab === k ? C.accent : C.textMid }}>{label}</button>
  );
  const secHead = (key, label, n, open, onToggle) => (
    <button onClick={onToggle} className="press" style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", background: "none", border: "none",
      padding: "10px 0 6px", cursor: "pointer", color: C.textMute, fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5 }}>
      <span style={{ width: 10 }}>{open ? "▾" : "▸"}</span>{label}
      <span style={{ marginLeft: "auto", textTransform: "none", letterSpacing: 0, fontWeight: 600 }}>{t({ one: "{n} change", other: "{n} changes" }, { n })}</span>
    </button>
  );

  return (
    <div onClick={sheet.dismiss} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: dialog ? 1000 : 60, display: "flex",
      alignItems: dialog ? "center" : "flex-end", justifyContent: "center",
      opacity: sheet.closing ? 0 : 1, transition: `opacity ${SHEET_EXIT_MS}ms ease` }}>
      {/* `dialog` (desktop): the same content as a centred window rather than a bottom sheet. */}
      <div ref={sheet.sheetRef} onClick={e => e.stopPropagation()} style={dialog
        ? { width: 520, maxWidth: "92vw", boxSizing: "border-box", maxHeight: "85vh", overflowY: "auto", background: C.surface,
            border: `1px solid ${C.border}`, borderRadius: 10, padding: "14px 18px 18px", boxShadow: "0 12px 40px rgba(0,0,0,.45)" }
        : { width: "100%", boxSizing: "border-box", maxHeight: "85%", overflowY: "auto", background: C.surface,
            borderTop: `1px solid ${C.border}`, borderRadius: "14px 14px 0 0", padding: "2px 16px 22px", ...sheetTransform(sheet) }}>
        {!dialog && <SheetGrabber grabHandlers={sheet.grabHandlers} style={{ margin: "0 -16px", padding: "8px 0 10px" }} />}
        <div style={{ display: "flex", alignItems: "flex-start", marginBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fit.name}</div>
            <button onClick={() => { haptic("light"); setPicking(p => !p); }} className="press"
              style={{ display: "flex", alignItems: "center", gap: 4, maxWidth: "100%", background: "none", border: "none", padding: "2px 0 0", cursor: "pointer",
                fontSize: 12, color: C.textMid, textAlign: "left" }}>
              <span style={{ flexShrink: 0 }}>{t("vs")}</span>
              <span style={{ color: C.accent, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {other ? (otherRef.ship !== ship ? `${otherRef.ship} · ${other.name}` : other.name) : t("Pick a fit")}</span>
              <span style={{ color: C.accent, flexShrink: 0 }}>{picking ? "▴" : "▾"}</span>
            </button>
          </div>
          <button onClick={sheet.dismiss} aria-label={t("Close")} style={{ background: "none", border: "none", color: C.textMid, fontSize: 20, cursor: "pointer", padding: "0 4px" }}>&times;</button>
        </div>

        {picking && (
          <div style={{ marginBottom: 10 }}>
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t("Search fits on any ship...")}
              autoCorrect="off" spellCheck={false}
              style={{ width: "100%", boxSizing: "border-box", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 8,
                padding: "8px 10px", color: C.text, fontSize: 13, marginBottom: 6 }} />
            {candidates.length === 0 && <div style={{ fontSize: 12, color: C.textMute, padding: "6px 2px" }}>{t("No other fits found")}</div>}
            {candidates.map(c => (
              <button key={`${c.ship}:${c.fit.id}`} onClick={() => { haptic("light"); setOtherRef({ ship: c.ship, id: c.fit.id }); setPicking(false); setOpenSecs({}); }}
                className="press" style={{ display: "block", width: "100%", textAlign: "left", background: otherRef?.id === c.fit.id && otherRef?.ship === c.ship ? C.accentLight : C.surfaceAlt,
                  border: `1px solid ${C.border}`, borderRadius: 7, padding: "7px 10px", marginBottom: 4, cursor: "pointer", color: C.text, fontSize: 12.5,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {c.ship !== ship && <span style={{ color: C.textMute }}>{c.ship} · </span>}{c.fit.name}
              </button>
            ))}
          </div>
        )}

        {other && !picking && <>
          {notes.map(n => <div key={n} style={{ fontSize: 11, color: C.warning, background: C.surfaceAlt, border: `1px solid ${C.border}`,
            borderRadius: 7, padding: "6px 9px", marginBottom: 8 }}>{n}</div>)}
          <div style={{ display: "flex", gap: 4, padding: 3, background: C.surfaceAlt, borderRadius: 8, marginBottom: 4 }}>
            {tabBtn("stats", t("Stats"))}{tabBtn("loadout", t("Changes"))}
          </div>

          {tab === "stats" && <>
            {stats.sections.length === 0 && <div style={{ textAlign: "center", color: C.textMute, fontSize: 12, padding: "24px 0" }}>{t("No stat differences")}</div>}
            {stats.sections.map(sec => {
              const open = openSecs[sec.key] ?? sec.open;
              return (
                <div key={sec.key}>
                  {secHead(sec.key, sectionLabel(sec.key), sec.rows.length, open, () => { haptic("light"); setOpenSecs(p => ({ ...p, [sec.key]: !open })); })}
                  {open && sec.rows.map(r => {
                    const col = r.better === "b" ? C.rig : r.better === "a" ? C.danger : C.text;
                    return (
                      <div key={r.key} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto auto auto", alignItems: "baseline", columnGap: 8,
                        padding: "5px 0", borderTop: `1px solid ${C.border}`, fontSize: 12.5 }}>
                        <span style={{ color: C.textMid, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{statLabel(r.key)}</span>
                        {r.fmt === "cap"
                          ? <><span style={{ color: C.textMute, textAlign: "right" }}>{fmtCap(r.capA)}</span><span style={{ color: C.textMute }}>→</span>
                              <span style={{ color: col, fontWeight: 700, textAlign: "right" }}>{fmtCap(r.capB)}</span></>
                          : <><span style={{ color: C.textMute, textAlign: "right" }}>{fmtVal(r.a, r.fmt)}</span><span style={{ color: C.textMute }}>→</span>
                              <span style={{ color: col, fontWeight: 700, textAlign: "right" }}>{fmtVal(r.b, r.fmt)}
                                {r.a != null && r.b != null && <span style={{ fontWeight: 600, fontSize: 11, marginLeft: 5 }}>{fmtDelta(r.a, r.b, r.fmt)}</span>}</span></>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {stats.unchanged > 0 && <div style={{ fontSize: 11, color: C.textMute, marginTop: 10 }}>{t({ one: "{n} stat unchanged", other: "{n} stats unchanged" }, { n: stats.unchanged })}</div>}
          </>}

          {tab === "loadout" && loadout && <>
            {loadout.groups.length === 0 && <div style={{ textAlign: "center", color: C.textMute, fontSize: 12, padding: "24px 0" }}>{t("Fitted identically")}</div>}
            {loadout.groups.map(g => (
              <div key={g.key} style={{ marginTop: 10 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: C.textMute, textTransform: "uppercase", letterSpacing: .5, marginBottom: 4 }}>{sectionLabel(g.key)}</div>
                {g.lines.map((l, i) => {
                  const mark = l.kind === "+" ? "+" : l.kind === "-" ? "−" : "~";
                  const col = l.kind === "+" ? C.rig : l.kind === "-" ? C.danger : C.accent;
                  const extra = (lab) => [lab?.ammo, lab?.rolled && t("rolled"), lab?.offline && t("offline")].filter(Boolean).join(", ");
                  const detail = l.kind === "~"
                    ? `${extra(l.from) || t("none")} → ${extra(l.to) || t("none")}`
                    : extra(l.label);
                  return (
                    <div key={i} style={{ display: "flex", gap: 8, padding: "4px 0", borderTop: `1px solid ${C.border}`, fontSize: 12.5, alignItems: "baseline" }}>
                      <span style={{ color: col, fontWeight: 800, width: 10, flexShrink: 0, textAlign: "center" }}>{mark}</span>
                      <span style={{ flex: 1, minWidth: 0, color: C.text }}>
                        {l.n > 1 && <span style={{ color: C.textMid }}>{l.n}× </span>}{l.name}
                        {detail && <span style={{ display: "block", fontSize: 11, color: C.textMute }}>{detail}</span>}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
            {loadout.same.length > 0 && <div style={{ fontSize: 11, color: C.textMute, marginTop: 12 }}>
              {t("Same: {list}", { list: loadout.same.map(l => sectionLabel(groupKeyOfLabel[l] ?? l)).join(", ") })}</div>}
          </>}

          {promotable && promoteOver && (
            <button onClick={() => { haptic("medium"); onPromote(promotable); }} className="press"
              style={{ width: "100%", marginTop: 16, padding: "11px 0", background: C.accentLight, border: `1px solid ${C.accentBorder}`, borderRadius: 8,
                color: C.accent, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {t("Promote {name} over {parent}", { name: promotable.name, parent: promoteOver.name })}
            </button>
          )}
        </>}
      </div>
    </div>
  );
}
