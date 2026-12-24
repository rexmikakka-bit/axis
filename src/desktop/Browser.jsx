import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { C } from "../theme.js";
import { t } from "../lib/i18n.js";
import { TYPES, tidByName, usesTurretHardpoint, usesLauncherHardpoint } from "../calc.js";
import { checkFitRestriction } from "../components/tabs.jsx";
import { eveIcon } from "../lib/icons.js";
import { REAL_MODULE_BROWSER, REAL_STRUCTURE_MODULE_BROWSER, OFF_MARKET_MODULES, MT_ROOTS, MT_CHILDREN, MT_ITEMS,
         generateEmptySlots, lookupShip } from "../lib/core.js";
import marketTreeData from "../data/market-tree.json";
import { jargonSearch, nameMatchesQuery, searchScore } from "../lib/jargon.js";
import { tagsOf, tagKey, allTags, fitsWithTag, toggleTag, renameTag, removeTagEverywhere, colorForTag, setTagColor } from "../lib/fit-tags.js";
import { TagChip } from "../components/FittingsScreen.jsx";
import { useTagColors, FitTagsDialog, TagEditDialog } from "./Tags.jsx";
import { metaOf, META_COLORS, compareForBrowser } from "../lib/meta.js";
import { buildShipTaxonomy, shipsUnder } from "../lib/ship-taxonomy.js";
import { nextFitId } from "../lib/fit-tabs.js";
import { getCachedPrices } from "../prices.js";
import { FitCost, fitCostParts } from "../components/ui.jsx";
import { variantCostFits, fitCostRatioOf, getCompatibleCharges, implantSetMembers, applyImplantSet } from "../lib/core.js";
import { fetchPrices } from "../prices.js";
import { useHeadroom } from "./Inspector.jsx";
import Menu from "./Menu.jsx";
import { ContextMenu, useRowSelect } from "./ContextMenu.jsx";
import { useInspect } from "./inspect-context.jsx";
import { typeTarget } from "./inspect.js";
import { useItems } from "./items-context.jsx";
import { itemKind, defaultAction, dragProps, fitDragProps } from "./items.js";
import AbyssalPane from "./AbyssalPane.jsx";
import { IS_WEB } from "./os-window.js";
import { DesktopAppNote } from "./update-check.jsx";
import { makeFork, makeCopy, applyFork, families, searchFamily, parentOf, promoteFork } from "../lib/fit-lineage.js";
import { CompareSheet, defaultCompareTarget } from "../components/CompareSheet.jsx";

// The desktop Browser (docs/desktop-handoff.md, "Browser"): one window, Market and Ships, as in
// pyfa. Both are trees that EXPAND IN PLACE — a caret per category, children indented beneath it —
// rather than the phone's drill-down pages. Market lists the selected category's modules in their own
// section below the tree.
//
// Reads the same data the phone's pickers do: REAL_MODULE_BROWSER for modules (with the phone's
// rig-size pruning), buildShipTaxonomy for hulls, the session's fit library for fits. Fitting a
// module goes through the Fitting window's own addMod (FitTab adderRef), so every fitting rule holds.
//
// With no rack chosen (click the lit one again), Market is CCP's whole market tree — the cargo
// picker's — so drones, implants, boosters, charges and plain cargo are all here. Double-click does
// what that item is for (items.js defaultAction: fit, load, launch, plug in, or put in the hold),
// right-click offers every other place it can go, and any row can be dragged onto a window.

const RACKS = [["high", "High"], ["mid", "Mid"], ["low", "Low"], ["rigs", "Rig"]];
const STRUCTURE_RACKS = [["high", "High"], ["mid", "Mid"], ["low", "Low"], ["rigs", "Rig"], ["services", "Service"]];
const INDENT = 14;

const Caret = ({ open }) => (
  <span aria-hidden="true" style={{ width: 10, flex: "none", fontSize: 9, color: C.textMid, transform: open ? "rotate(90deg)" : "none", transition: "transform .12s" }}>▶</span>
);

// `iconSize`: market categories keep 16 px; hulls and fits draw their ship at 24, big enough to tell a
// Rifter from a Breacher at a glance, with the row grown to suit.
// `drag`: props that make the row draggable (a saved fit onto Projected or Command).
function TreeRow({ depth, open, leaf, selected, icon, iconSize = 16, label, sub, onClick, onContextMenu, title, drag }) {
  return (
    <div role="treeitem" aria-expanded={leaf ? undefined : open} aria-selected={selected} onClick={onClick} onContextMenu={onContextMenu} title={title} {...drag}
      style={{ display: "flex", alignItems: "center", gap: iconSize > 16 ? 8 : 6, minHeight: iconSize > 16 ? iconSize + 8 : 26, padding: `2px 10px 2px ${10 + depth * INDENT}px`, cursor: "pointer",
               background: selected ? C.surfaceAlt : "transparent", boxShadow: selected ? `inset 2px 0 0 ${C.accent}` : "none", fontSize: 13.5 }}
      onMouseEnter={e => { if (!selected) e.currentTarget.style.background = `${C.surfaceAlt}99`; }}
      onMouseLeave={e => { if (!selected) e.currentTarget.style.background = "transparent"; }}>
      {leaf ? <span style={{ width: 10, flex: "none" }} /> : <Caret open={open} />}
      {icon && <img className="eve-icon" src={icon} width={iconSize} height={iconSize} alt="" style={{ flex: "none", borderRadius: iconSize > 16 ? 4 : 0 }} onError={e => { e.target.style.visibility = "hidden"; }} />}
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: C.text }}>{label}</span>
      {sub && <span style={{ fontSize: 12, color: C.textMid, flex: "none" }}>{sub}</span>}
    </div>
  );
}

// With an ✕ to clear it once there is something in it; Escape in the box clears it too.
const SearchBox = ({ value, onChange, placeholder, inputRef }) => (
  <div style={{ position: "relative", margin: "8px 10px 6px", flex: "none" }}>
    <input ref={inputRef} data-desk-search value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
      onKeyDown={e => { if (e.key === "Escape" && value) { e.stopPropagation(); onChange(""); } }}
      style={{ height: 28, boxSizing: "border-box", width: "100%", padding: value ? "0 30px 0 10px" : "0 10px", borderRadius: 6, fontSize: 13.5,
               background: C.bg, border: `1px solid ${C.borderStrong}`, color: C.text, outline: "none" }} />
    {value && <button type="button" onClick={() => onChange("")} aria-label={t("Clear search")} title={t("Clear search")}
      style={{ position: "absolute", right: 4, top: 4, width: 20, height: 20, padding: 0, border: "none", borderRadius: 10, cursor: "pointer",
               background: C.surfaceAlt, color: C.textMid, fontSize: 13, lineHeight: "20px" }}>✕</button>}
  </div>
);

// ── Market ─────────────────────────────────────────────────────────────────────────────────────
function useMarketTree(rack, isStructure, hullRigSize) {
  return useMemo(() => {
    const base = (isStructure ? REAL_STRUCTURE_MODULE_BROWSER : REAL_MODULE_BROWSER)[rack] ?? [];
    if (rack !== "rigs" || hullRigSize == null) return base;
    // The phone picker's rig pruning: only this hull's rig size, and a category left with a single
    // "<Size> <name>" child has that child hoisted (ui.jsx ModuleBrowserSheet).
    const keep = m => { const rs = TYPES[String(m.typeID)]?.a?.rigSize; return rs == null || rs === hullRigSize; };
    const prune = ns => ns.map(n => ({ ...n, mods: (n.mods ?? []).filter(keep), children: prune(n.children ?? []) })).filter(n => n.mods.length || n.children.length);
    const SIZE = /^(Small|Medium|Large|X-Large)\s+/;
    const collapse = n => {
      const children = (n.children ?? []).map(collapse);
      if ((n.mods?.length ?? 0) === 0 && children.length === 1) {
        const c = children[0];
        if (SIZE.test(c.name) && c.name.replace(SIZE, "") === n.name) return { ...n, mods: c.mods, children: c.children, iconTid: n.iconTid ?? c.iconTid };
      }
      return { ...n, children };
    };
    return prune(base).map(collapse);
  }, [rack, isStructure, hullRigSize]);
}

// CCP's market groups (market-tree.json, the cargo picker's tree) in the module tree's node shape,
// less what a fit can't use. Ships are opened from the Ships tab, not added to a fit. Of Structures,
// only the Deployable Structures carry (mobile depots, tractor units, cyno inhibitors…), so that group
// takes the Structures root's place and the structure hulls (citadels, engineering complexes,
// refineries, FLEX) go. Structure Equipment and Modifications stay: a structure fit needs them.
const MG_SHIPS = 4, MG_STRUCTURES = 477, MG_DEPLOYABLES = 404;
let everything = null;
function marketEverything() {
  if (everything) return everything;
  const node = (gid) => ({ id: `mt:${gid}`, name: marketTreeData.g[gid]?.n ?? String(gid), iconTid: marketTreeData.g[gid]?.i ?? null,
                           mods: MT_ITEMS[gid] ?? [], children: (MT_CHILDREN[gid] ?? []).map(node) });
  const roots = MT_ROOTS.map(Number).flatMap(gid => gid === MG_SHIPS ? [] : gid === MG_STRUCTURES ? [MG_DEPLOYABLES] : [gid]);
  return (everything = roots.map(node).sort((x, y) => x.name.localeCompare(y.name)));
}
// Every item the All search reaches: what that tree holds, plus the fittable modules CCP does not sell.
let searchable = null;
const allItems = () => searchable ??= [...allMods(marketEverything()), ...Object.values(OFF_MARKET_MODULES).flat().filter(m => m.typeID != null && !marketTreeData.t[String(m.typeID)])];
const RACK_KEY = "axis_desk_browser_rack";
const LEGAL_KEY = "axis_desk_browser_legal";
// "Legal": could this module EVER go on this hull, whatever else is fitted? The phone's own fitting
// rules (checkFitRestriction: rig size, CCP's canFitShipGroup/Type whitelists, structure vs ship
// modules, the T3C covert subsystem), plus the two the hull's layout decides on its own: a turret or
// launcher needs a hardpoint of its kind, and a module needs a slot of its rack. Never fitting
// COST: a module that only needs more CPU or grid than is left stays (that is what "won't fit" says).
// Only modules are judged; charges, drones and everything else always pass.
const RACK_SLOTS = { high: "hiSlots", mid: "medSlots", low: "lowSlots", rigs: "rigSlots", services: "serviceSlots" };
function legalOn(ship, subsystems) {
  return (m) => {
    if (!m?.typeID || !ship) return true;
    const k = itemKind(m);
    if (k.kind !== "module") return true;
    if (checkFitRestriction(m.typeID, ship, subsystems)) return false;
    const e = TYPES[m.typeID]?.e ?? TYPES[String(m.typeID)]?.e;
    if (usesTurretHardpoint(e) && !(ship.turrets > 0)) return false;
    if (usesLauncherHardpoint(e) && !(ship.launchers > 0)) return false;
    const slotKey = RACK_SLOTS[k.rack];
    if (slotKey && ship[slotKey] != null && !(ship[slotKey] > 0) && k.rack !== "subsystems") return false;
    return true;
  };
}
/** `nodes` with every module that fails `ok` removed, and every category left empty pruned. */
function pruneTree(nodes, ok) {
  const out = [];
  for (const n of nodes) {
    const mods = (n.mods ?? []).filter(ok), children = pruneTree(n.children ?? [], ok);
    if (mods.length || children.length) out.push({ ...n, mods, children });
  }
  return out;
}
const RECENT_KEY = "axis_desk_recent_shown";
const WEB_NOTE_KEY = "axis_web_note_hidden";   // the browser build's desktop-app note, dismissed
// How many saved fits a Ships search lists before it says how many more matched.
const FIT_HIT_CAP = 100;
const KIND_LABEL = { module: "Module", charge: "Charge", drone: "Drone", fighter: "Fighter", implant: "Implant", booster: "Booster", ship: "Ship" };

/** The categories from the root down to the one listing `typeID`, or null when no category lists it. */
function pathTo(nodes, typeID) {
  for (const n of nodes) {
    if ((n.mods ?? []).some(m => Number(m.typeID) === typeID)) return [n];
    const p = pathTo(n.children ?? [], typeID);
    if (p) return [n, ...p];
  }
  return null;
}
const allMods = (nodes) => nodes.flatMap(n => [...(n.mods ?? []), ...allMods(n.children ?? [])]);
const isk = (n) => n == null ? "" : n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));

// Click selects, double click (or Enter) does the item's own action, right click lists every place
// it can go; drag it onto a window to put it there. `actions` is [{label, onSelect}], primary first.
// A module's fitting cost is the phone's (ui.jsx FitCost: the PG and CPU glyphs, a red figure the fit
// cannot afford) with "won't fit" spelled out beside it; the price sits bottom right.
function ItemRow({ mod, price, actions, onInfo, rowProps, rack, kind, headroom }) {
  const a = TYPES[String(mod.typeID)]?.a ?? {};
  const meta = metaOf(mod.typeID, mod.meta);
  const primary = actions[0];
  const rp = rowProps(mod.typeID ?? mod.name, { target: mod.typeID ? typeTarget(mod.typeID, kind === "module" ? rack : undefined) : undefined, onOpen: () => primary?.onSelect(), repeat: true, items: [
    ...actions.map((x, i) => ({ ...x, hint: i === 0 ? t("Double-click") : undefined })),
    actions.length > 0 && { divider: true },
    { label: t("Show info"), onSelect: () => onInfo({ typeID: mod.typeID, tab: "info" }) },
    kind !== "ship" && { label: t("Variations"), onSelect: () => onInfo({ typeID: mod.typeID, tab: "variations" }) },
  ].filter(Boolean) });
  return (
    <div role="option" tabIndex={0} data-type-id={mod.typeID} {...rp} {...dragProps(mod)} onKeyDown={e => { if (e.key === "Enter") primary?.onSelect(); }}
      title={primary ? t("Double-click: {action} · drag onto a window", { action: primary.label }) : undefined}
      style={{ ...rp.style, display: "grid", gridTemplateColumns: "16px minmax(0,1fr) auto", columnGap: 8, rowGap: 1, padding: "5px 10px", outline: "none",
               borderBottom: `1px solid ${C.border}99` }}>
      <img className="eve-icon" src={eveIcon(mod.typeID, 32)} width={16} height={16} alt="" style={{ gridRow: "1 / 3", alignSelf: "center" }} onError={e => { e.target.style.visibility = "hidden"; }} />
      <span style={{ fontSize: 13.5, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", gridColumn: "2 / 4" }}>{mod.name}</span>
      <span style={{ fontSize: 12, color: C.textMid, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0 8px", minWidth: 0, fontVariantNumeric: "tabular-nums" }}>
        {kind && kind !== "module" && kind !== "cargo" && <span>{t(KIND_LABEL[kind])}</span>}
        {(kind === "module" || kind === "charge" || kind === "drone" || kind === "fighter") && <span style={{ color: META_COLORS[meta] ?? C.textMid }}>{meta}</span>}
        {kind === "cargo" && mod.vol != null && <span>{+(+mod.vol).toFixed(2)} m³</span>}
        {/* The phone's glyph line, its figures at regular weight as this row had them before the
            glyphs (Owen: more readable on desktop); a figure the fit cannot afford is still red. */}
        {kind === "module" && <span className="desk-plain-figures" style={{ display: "inline-flex" }}><FitCost item={mod} headroom={headroom} size={12} /></span>}
        {kind === "module" && headroom && variantCostFits(fitCostParts(mod, mod.mutations), { cpu: 0, pg: 0, calib: 0 }, headroom, fitCostRatioOf(headroom, mod.typeID)) === false
          && <span style={{ color: C.danger, whiteSpace: "nowrap" }}>{t("won't fit")}</span>}
      </span>
      <span style={{ fontSize: 12, color: C.textMid, textAlign: "right", alignSelf: "end", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{isk(price)}</span>
    </div>
  );
}

// A destination the Market can be narrowed to ("+" in that window): what goes there, and what to call it.
const DESTS = {
  drones:   { label: () => t("Drones"),   ok: (k) => k.kind === "drone" },
  fighters: { label: () => t("Fighters"), ok: (k) => k.kind === "fighter" },
  implants: { label: () => t("Implants"), ok: (k, slot) => k.kind === "implant" && (!slot || k.slot === slot) },
  boosters: { label: () => t("Boosters"), ok: (k) => k.kind === "booster" },
  cargo:    { label: () => t("Cargo"),    ok: (k) => k.kind !== "ship" },
};
const SPLIT_KEY = "axis_desk_browser_split";
// The charges the fitted modules can load, by typeID (the phone cargo browser's "For active fit").
function fitChargeIds(slots) {
  const ids = new Set([28668]);   // Nanite Repair Paste: every fit can carry it for overheat repairs
  for (const sec of ["high", "mid", "low"]) for (const m of slots?.[sec] ?? []) {
    if (m.type === "empty" || !m.name) continue;
    for (const c of getCompatibleCharges(m)) if (c.typeID != null) ids.add(Number(c.typeID));
  }
  return ids;
}

function MarketPane({ s, ship, cs, adderRef, remoteAdd, request }) {
  const headroom = useHeadroom(s, ship, cs);
  const isStructure = (TYPES[ship?.typeID]?.c ?? TYPES[ship?.typeID]?.category) === 65;
  // null = no rack: everything. Remembered, like the window's other choices.
  const [rack, setRackState] = useState(() => { try { const v = localStorage.getItem(RACK_KEY); return v === "all" ? null : v || null; } catch { return null; } });
  const setRack = (r) => { setRackState(r); try { localStorage.setItem(RACK_KEY, r ?? "all"); } catch { /* private mode */ } };
  const itemOps = useItems();
  const [open, setOpen] = useState(() => new Set());
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [ctx, setCtx] = useState(null);   // a category's right-click menu, {x, y, items}
  const insp = useInspect();
  // What the list is narrowed to when a window's "+" asked for it ({to, slot}), or null. Cleared by
  // its chip's ✕ or by picking a rack; not remembered, since it answers one request.
  const [dest, setDest] = useState(null);
  const [fitOnly, setFitOnly] = useState(false);   // just the charges the fit can load (everything, or for Cargo)
  // A request ({rack} from an empty module slot, {dest, slot} from a window's "+"): that rack or that
  // destination, a fresh search, and the cursor in this pane's own search box. Focused from here, after
  // this pane has rendered, and retried for a moment: the Ships pane's box was still the one on screen
  // when the request arrived, and the double-click that sent it can still move focus as the Browser
  // comes to the front.
  const searchRef = useRef(null);
  useEffect(() => {
    if (!request?.rack && !request?.dest) return;
    if (request.rack) { setRack(request.rack); setDest(null); }
    else { setRack(null); setDest({ to: request.dest, slot: request.slot ?? null }); setFitOnly(false); }
    setSelected(null); setOpen(new Set()); setSearch("");
    let tries = 0;
    const id = setInterval(() => { const el = searchRef.current; if (el && document.activeElement !== el) el.focus(); if (++tries >= 6) clearInterval(id); }, 50);
    return () => clearInterval(id);
  }, [request?.n]);   // eslint-disable-line react-hooks/exhaustive-deps
  // A market row opens as a type with its rack, so its Variations window can fit a variant.
  const setInfo = ({ typeID, tab }) => insp.inspect(typeTarget(typeID, rack && itemKind({ typeID }).kind === "module" ? rack : undefined), tab);
  const rs = useRowSelect();
  // "Show in market" ({show: typeID}): the whole Market, every category down to the item's open, the
  // item selected and scrolled to. Legal only is turned off when it hides the item (a cargo rig of the
  // wrong size); an item the Market doesn't list (a rolled abyssal) says so.
  const listRef = useRef(null), treeRef = useRef(null);
  useEffect(() => {
    if (request?.show == null) return;
    const id = Number(request.show);
    let path = pathTo(okFor ? pruneTree(marketEverything(), okFor) : marketEverything(), id);
    if (!path && okFor) { path = pathTo(marketEverything(), id); if (path) setLegal(false); }
    setRack(null); setDest(null); setFitOnly(false); setSearch("");
    if (!path) { setSelected(null); itemOps.notify?.(t("That item isn't on the market.")); return; }
    const leaf = path[path.length - 1];
    setOpen(new Set(path.map(n => n.id))); setSelected(leaf.id);
    rs.setSel(leaf.mods.find(m => Number(m.typeID) === id)?.typeID ?? id);
    let tries = 0;
    const tick = setInterval(() => {
      const row = listRef.current?.querySelector(`[data-type-id="${id}"]`);
      if (row) { row.scrollIntoView({ block: "center" }); treeRef.current?.querySelector('[role="treeitem"][aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }
      if (row || ++tries >= 10) clearInterval(tick);
    }, 50);
    return () => clearInterval(tick);
  }, [request?.n]);   // eslint-disable-line react-hooks/exhaustive-deps
  // The tree's share of the space above the item list (0.15–0.85), dragged on the line between them and
  // remembered.
  const [split, setSplitState] = useState(() => { try { const v = Number(localStorage.getItem(SPLIT_KEY)); return v >= 0.15 && v <= 0.85 ? v : 0.5; } catch { return 0.5; } });
  const setSplit = (v) => { const c = Math.min(0.85, Math.max(0.15, v)); setSplitState(c); try { localStorage.setItem(SPLIT_KEY, String(c)); } catch { /* private mode */ } };
  const splitBox = useRef(null);
  const startSplit = (e) => {
    const box = splitBox.current?.getBoundingClientRect(); if (!box || !(box.height > 0)) return;
    e.preventDefault();
    const move = (ev) => setSplit((ev.clientY - box.top) / box.height);
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  // "abyssal": the My Abyssals chip, your saved rolls (AbyssalPane) in place of a rack's tree.
  const abyssal = rack === "abyssal" && !isStructure;
  const rackTree = useMarketTree(rack && rack !== "abyssal" ? rack : "high", isStructure, TYPES[ship?.typeID]?.a?.rigSize ?? null);
  // Legal only (on by default; remembered): modules this hull can never fit are left out of the
  // tree, its counts and the search alike.
  const [legal, setLegalState] = useState(() => { try { return localStorage.getItem(LEGAL_KEY) !== "0"; } catch { return true; } });
  const setLegal = (v) => { setLegalState(v); try { localStorage.setItem(LEGAL_KEY, v ? "1" : "0"); } catch { /* private mode */ } };
  const okFor = useMemo(() => legal && ship ? legalOn(ship, s.slots?.subsystems) : null, [legal, ship, s.slots?.subsystems]);
  // "Fit's charges" narrows the whole Market, or the Cargo destination; a rack or another destination has no charges to narrow.
  const chargesChip = !rack && (!dest || dest.to === "cargo");
  const chargeIds = useMemo(() => chargesChip && fitOnly ? fitChargeIds(s.slots) : null, [chargesChip, fitOnly, s.slots]);
  const destOk = useMemo(() => {
    if (!dest || rack) return null;
    const rule = DESTS[dest.to]?.ok;
    return rule ? (m) => rule(itemKind(m), dest.slot) : null;
  }, [dest, rack]);
  const keep = useMemo(() => {
    const fs = [okFor, destOk, chargeIds && ((m) => chargeIds.has(Number(m.typeID)))].filter(Boolean);
    return fs.length ? (m) => fs.every(f => f(m)) : null;
  }, [okFor, destOk, chargeIds]);
  const fullTree = rack ? rackTree : marketEverything();
  const tree = useMemo(() => keep ? pruneTree(fullTree, keep) : fullTree, [fullTree, keep]);
  // Narrowed to a destination, its few top categories start open, so the first click is on an item.
  const treeRoots = tree.map(nd => nd.id).join(",");
  useEffect(() => { if ((destOk || chargeIds) && tree.length <= 3) setOpen(new Set(tree.map(nd => nd.id))); }, [treeRoots, !!destOk, !!chargeIds]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Prices for what is on screen, fetched as the list changes (the shared cache answers what it has at
  // once); nothing is fetched for the whole tree.
  const prices = getCachedPrices(s.priceHub, s.priceSource);
  const [fetched, setFetched] = useState(() => new Map());
  const priceOf = (id) => fetched.get(Number(id)) ?? fetched.get(String(id)) ?? prices.get(String(id)) ?? prices.get(Number(id)) ?? null;

  const find = (nodes, id) => { for (const n of nodes) { if (n.id === id) return n; const f = find(n.children ?? [], id); if (f) return f; } return null; };
  // Deferred: the search box shows each keystroke on the next frame, and the result list follows in
  // an interruptible render, so fast typing never waits on a list it is about to replace.
  const q = useDeferredValue(search).trim().toLowerCase();
  // Ordered as on the phone (lib/meta.js compareForBrowser): T2 first, then T1, faction, deadspace,
  // officer, each by meta level. A rack's tree is already built in that order (with its ancillary-first
  // rule); the full market tree is stored A–Z, so its lists are sorted here. A search is the phone's
  // own (jargon.js jargonSearch): blocked by module group, the best match first, meta order inside.
  // Memoised on what the list depends on, which is not the fit: re-running the search on every edit
  // (adding a booster, say) cost ~70 ms a time.
  const items = useMemo(() => q
    ? (jargonSearch(q, rack ? allMods(tree) : keep ? allItems().filter(keep) : allItems()) ?? []).slice(0, 200)
    : (selected ? (rack ? find(tree, selected)?.mods ?? [] : [...(find(tree, selected)?.mods ?? [])].sort(compareForBrowser)) : []),
    [q, rack, tree, selected, keep]);   // eslint-disable-line react-hooks/exhaustive-deps
  // The rows' "won't fit" marks trail the fit by a render: their cost-ratio probe is a whole-fit pass,
  // and deferring it lets the edit itself paint first.
  const rowHeadroom = useDeferredValue(headroom);

  const listedIds = items.map(m => m.typeID).filter(Boolean);
  const listedKey = listedIds.join(",");
  useEffect(() => {
    if (!listedIds.length) return;
    let live = true;
    fetchPrices(listedIds, s.priceHub, s.priceSource).then(m => { if (live && m) setFetched(prev => { const next = new Map(prev); for (const [k, v] of m) next.set(Number(k), v); return next; }); }).catch(() => {});
    return () => { live = false; };
  }, [listedKey, s.priceHub, s.priceSource]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fit = (mod) => {
    if (!ship) return;
    if (adderRef?.current) return adderRef.current(rack, mod);
    remoteAdd?.(rack, mod);
  };
  // A rack's own list fits into that rack, as before; otherwise the item goes where it belongs, and
  // the menu offers every other destination that would take it.
  const DEST_LABEL = { fitting: null, drones: t("Add to drone bay"), fighters: t("Add to fighter bay"), implants: t("Plug in"), boosters: t("Add booster"), cargo: t("Add to cargo") };
  const actionsFor = (m) => {
    const it = { typeID: m.typeID, name: m.name, vol: m.vol };
    if (rack) return [{ label: t("Fit"), onSelect: () => fit(m) }, { label: t("Add to cargo"), onSelect: () => itemOps.add(it, "cargo") }];
    const d = dest && itemOps.accepts(dest.to, it) ? { to: dest.to, label: DEST_LABEL[dest.to] } : defaultAction(it, { slots: s.slots, hasFighters: itemOps.hasFighters });
    const out = d.to ? [{ label: d.label, onSelect: () => itemOps.add(it, d.to) }] : [];
    for (const to of Object.keys(DEST_LABEL)) if (to !== d.to && to !== "fitting" && itemOps.accepts(to, it)) out.push({ label: DEST_LABEL[to], onSelect: () => itemOps.add(it, to) });
    // A set implant can bring its whole set, as the Implants window's "+ set" does: every member into
    // its own slot, the other slots left as they are.
    const set = itemKind(it).kind === "implant" ? implantSetMembers(m.name) : null;
    if (set && s.setImplants) out.push({ label: t("+ {set} set", { set: set.setName }), onSelect: () => s.setImplants(prev => applyImplantSet(prev ?? [], set)) });
    return out;
  };
  const toggle = (n) => {
    const hasKids = (n.children ?? []).length > 0;
    if (hasKids) setOpen(o => { const x = new Set(o); x.has(n.id) ? x.delete(n.id) : x.add(n.id); return x; });
    if ((n.mods ?? []).length) setSelected(n.id);
  };
  const renderNodes = (nodes, depth) => nodes.map(n => {
    const hasKids = (n.children ?? []).length > 0;
    const isOpen = open.has(n.id);
    return (
      <div key={n.id} role="group">
        <TreeRow depth={depth} open={isOpen} leaf={!hasKids} selected={selected === n.id} label={n.name}
          icon={n.iconTid ? eveIcon(n.iconTid, 32) : null} sub={!hasKids && n.mods?.length ? String(n.mods.length) : null} onClick={() => toggle(n)}
          onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, items: [
            hasKids ? { label: isOpen ? t("Collapse") : t("Expand"), onSelect: () => toggle(n) } : { label: t("Show items"), onSelect: () => toggle(n) },
            { label: t("Collapse all"), disabled: open.size === 0, onSelect: () => setOpen(new Set()) },
          ] }); }} />
        {hasKids && isOpen && renderNodes(n.children, depth + 1)}
      </div>
    );
  });

  if (!ship) return <div style={{ padding: 14, fontSize: 13, color: C.textMid }}>{t("Open a fit from the Browser to see it here.")}</div>;
  return (
    <>
      <div style={{ display: "flex", gap: 6, padding: "8px 10px 0", flex: "none", flexWrap: "wrap" }}>
        {(isStructure ? STRUCTURE_RACKS : RACKS).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={rack === k} title={rack === k ? t("Show everything") : undefined}
            onClick={() => { setRack(rack === k ? null : k); setDest(null); setSelected(null); setOpen(new Set()); }}
            style={{ height: 22, padding: "0 10px", borderRadius: 11, fontSize: 12.5, cursor: "pointer",
                     background: rack === k ? C.accentLight : "transparent", border: `1px solid ${rack === k ? C.accent : C.borderStrong}`,
                     color: rack === k ? C.accent : C.textMid }}>{t(label)}</button>
        ))}
        {!isStructure && <button type="button" aria-pressed={abyssal} title={abyssal ? t("Show everything") : t("Your saved abyssal modules")}
          onClick={() => { setRack(abyssal ? null : "abyssal"); setDest(null); setSelected(null); setOpen(new Set()); }}
          style={{ height: 22, padding: "0 10px", borderRadius: 11, fontSize: 12.5, cursor: "pointer",
                   background: abyssal ? `${C.danger}22` : "transparent", border: `1px solid ${abyssal ? C.danger : C.borderStrong}`,
                   color: abyssal ? C.danger : C.textMid }}>{t("My Abyssals")}</button>}
        {chargesChip && <button type="button" aria-pressed={fitOnly} onClick={() => { setFitOnly(v => !v); setSelected(null); }} title={t("Only the charges this fit's modules can load")}
          style={{ height: 22, padding: "0 10px", borderRadius: 11, fontSize: 12.5, cursor: "pointer", marginLeft: "auto",
                   background: fitOnly ? C.accentLight : "transparent", border: `1px solid ${fitOnly ? C.accent : C.borderStrong}`, color: fitOnly ? C.accent : C.textMid }}>{t("Fit's charges")}</button>}
        {!abyssal && <button type="button" aria-pressed={legal} onClick={() => setLegal(!legal)}
          title={legal ? t("Showing only modules this hull can fit. Click to show everything") : t("Show only modules this hull can fit (wrong-size rigs, hull-restricted modules and weapons without a hardpoint are hidden)")}
          style={{ height: 22, padding: "0 10px", borderRadius: 11, fontSize: 12.5, cursor: "pointer", marginLeft: chargesChip ? 0 : "auto",
                   background: legal ? C.accentLight : "transparent", border: `1px solid ${legal ? C.accent : C.borderStrong}`,
                   color: legal ? C.accent : C.textMid }}>{t("Legal")}</button>}
      </div>
      {destOk && <div style={{ display: "flex", gap: 6, padding: "6px 10px 0", flex: "none", flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 22, padding: "0 4px 0 10px", borderRadius: 11, fontSize: 12.5,
                       background: C.accentLight, border: `1px solid ${C.accent}`, color: C.accent }}>
          {t("For {dest}", { dest: DESTS[dest.to].label() })}
          <button type="button" onClick={() => { setDest(null); setSelected(null); setOpen(new Set()); }} aria-label={t("Show everything")} title={t("Show everything")}
            style={{ width: 16, height: 16, padding: 0, border: "none", borderRadius: 8, background: "transparent", color: C.accent, cursor: "pointer", fontSize: 12, lineHeight: "16px" }}>✕</button>
        </span>
        {/* Its own chip, so the slot can go while the implants stay: every slot's implants, searchable. */}
        {dest.slot && <span style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 22, padding: "0 4px 0 10px", borderRadius: 11, fontSize: 12.5,
                       background: C.accentLight, border: `1px solid ${C.accent}`, color: C.accent }}>
          {t("Slot {n}", { n: dest.slot })}
          <button type="button" onClick={() => setDest(d => ({ ...d, slot: null }))} aria-label={t("Every slot")} title={t("Every slot")}
            style={{ width: 16, height: 16, padding: 0, border: "none", borderRadius: 8, background: "transparent", color: C.accent, cursor: "pointer", fontSize: 12, lineHeight: "16px" }}>✕</button>
        </span>}
      </div>}
      <SearchBox inputRef={searchRef} value={search} onChange={setSearch}
        placeholder={abyssal ? t("Search your rolls") : rack ? t("Search modules") : destOk ? t("Search {dest}", { dest: DESTS[dest.to].label().toLowerCase() }) : t("Search everything")} />
      {abyssal && <AbyssalPane s={s} ship={ship} search={search} rowProps={rs.rowProps} TreeRow={TreeRow} headroom={headroom}
        fit={(rk, mod) => { if (!ship) return; if (adderRef?.current) adderRef.current(rk, mod); else remoteAdd?.(rk, mod); }} />}
      {!abyssal && <div ref={splitBox} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {!q && <>
        <div ref={treeRef} role="tree" style={{ flex: `0 0 ${split * 100}%`, minHeight: 60, overflowY: "auto" }}>{renderNodes(tree, 0)}</div>
        {/* Drag to share the window between the categories and their items; double-click for half and half. */}
        <div role="separator" aria-orientation="horizontal" aria-label={t("Resize")} title={t("Drag to resize · double-click to reset")}
          onPointerDown={startSplit} onDoubleClick={() => setSplit(0.5)}
          onPointerEnter={e => { e.currentTarget.firstChild.style.background = C.accent; }} onPointerLeave={e => { e.currentTarget.firstChild.style.background = C.border; }}
          style={{ flex: "none", height: 9, margin: "-4px 0", position: "relative", zIndex: 2, cursor: "row-resize", touchAction: "none",
                   display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 4, height: 1, background: C.border }} />
          {/* A grip, so the line reads as something to drag. */}
          <div style={{ position: "relative", width: 28, height: 5, borderRadius: 3, background: C.surface, border: `1px solid ${C.borderStrong}` }} />
        </div>
      </>}
      <div ref={listRef} style={{ flex: "1 1 0", minHeight: 60, overflowY: "auto" }}>
        {items.length
          ? items.map(m => <ItemRow key={m.typeID ?? m.name} mod={m} price={priceOf(m.typeID)} actions={actionsFor(m)} onInfo={setInfo} rowProps={rs.rowProps} rack={rack}
              kind={rack ? "module" : itemKind(m).kind} headroom={rowHeadroom} />)
          : <div style={{ padding: "10px 12px", fontSize: 13, color: C.textMid }}>{q ? (rack ? t("No modules found") : t("Nothing found")) : t("Pick a category above.")}</div>}
      </div>
      </div>}
      {rs.view}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={() => setCtx(null)} />}
    </>
  );
}

// ── Ships ──────────────────────────────────────────────────────────────────────────────────────
function ShipsPane({ s }) {
  const insp = useInspect();
  const tree = useMemo(() => buildShipTaxonomy(), []);
  const [open, setOpen] = useState(() => new Set());
  const [openFams, setOpenFams] = useState({});   // fork families opened/shut by hand; absent = the default
  const [comparing, setComparing] = useState(null);   // {ship, id}: the fit whose Compare dialog is open
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState(null);   // {ship, id, at}: the fit, and which of its rows is the field
  const [ctx, setCtx] = useState(null);   // {x, y, items}
  const openCtx = (e, items) => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, items }); };
  const fitsDB = s.fitsDB ?? {};
  const toggle = (key) => setOpen(o => { const x = new Set(o); x.has(key) ? x.delete(key) : x.add(key); return x; });

  // The phone's "modified" stamp: a display string, set on create, rename and duplicate (FittingsScreen).
  const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const createFit = (ship) => {
    const taken = new Set((fitsDB[ship] || []).map(f => f.name));
    const base = t("New Fit"); let name = base, n = 2;
    while (taken.has(name)) name = `${base} ${n++}`;
    const nf = { id: nextFitId(fitsDB), name, modified: today(), tags: [], slots: generateEmptySlots(lookupShip(ship)) };
    s.setFitsDB(prev => ({ ...prev, [ship]: [...(prev[ship] || []), nf] }));
    s.loadFit(ship, name, nf);
  };
  // Duplicate is a plain copy; Fork (lib/fit-lineage.js) remembers its parent and nests under it in
  // the tree, as the phone's two buttons do.
  const duplicate = (ship, fit, fork = false) => {
    const taken = new Set((fitsDB[ship] || []).map(f => f.name));
    const base = `${fit.name} ${fork ? t("fork") : t("copy")}`; let name = base, n = 2;
    while (taken.has(name)) name = `${base} ${n++}`;
    const fields = { id: nextFitId(fitsDB), name, modified: today() };
    const copy = fork ? makeFork(fit, fields) : makeCopy(fit, fields);
    s.setFitsDB(prev => fork ? applyFork(prev, ship, fit, copy) : { ...prev, [ship]: [...(prev[ship] || []), copy] });
    // Opened straight away, in a new tab, so the copy is what you edit next. Handed over whole: the
    // library has not taken the copy yet, and looking it up there would open an empty fit.
    s.openFitInNewTab(ship, name, copy);
  };
  const rename = (ship, id, name) => {
    name = name.trim(); setRenaming(null);
    if (!name) return;
    const old = fitsDB[ship]?.find(f => f.id === id);
    if (!old || old.name === name || (fitsDB[ship] || []).some(f => f.name === name)) return;
    s.setFitsDB(prev => ({ ...prev, [ship]: prev[ship].map(f => f.id === id ? { ...f, name, modified: today() } : f) }));
    if (s.activeFit?.ship === ship && s.activeFit?.fitName === old.name) s.setActiveFit({ ship, fitName: name });
  };
  const remove = (ship, fit) => { if (window.confirm(t('Delete "{name}"?', { name: fit.name }))) s.deleteFit(ship, fit); };

  // Tags (lib/fit-tags.js): the phone's cross-hull axis. A fit's own tags in its row and its Tags…
  // dialog; every tag as a branch of the tree, with its fits under it; a tag's own menu to edit it.
  const [tagColors, setTagColors] = useTagColors();
  const tagList = useMemo(() => allTags(fitsDB), [fitsDB]);
  const tagNames = tagList.map(x => x.name);
  const [tagFit, setTagFit] = useState(null);   // {ship, id}: whose Tags… dialog is open
  const [tagEdit, setTagEdit] = useState(null);   // the tag whose edit dialog is open
  const toggleFitTag = (ship, id, name) => s.setFitsDB(prev => ({ ...prev, [ship]: (prev[ship] || []).map(f => f.id === id ? toggleTag(f, name) : f) }));
  // Renaming onto an existing tag merges the two, and the old name's colour stays behind (the phone's rule).
  const renameTagTo = (from, to) => {
    const merging = tagNames.some(x => tagKey(x) === tagKey(to));
    s.setFitsDB(prev => renameTag(prev, from, to));
    setTagColors(prev => { const { [tagKey(from)]: old, ...rest } = prev ?? {}; return merging || old == null ? rest : { ...rest, [tagKey(to)]: old }; });
    setOpen(o => { const x = new Set(o); if (x.delete(`tag:${tagKey(from)}`)) x.add(`tag:${tagKey(to)}`); return x; });
  };
  const deleteTag = (name, count) => {
    if (!window.confirm(t({ one: 'Remove the tag "{tag}" from {n} fit? The fits themselves are kept.', other: 'Remove the tag "{tag}" from {n} fits? The fits themselves are kept.' }, { tag: name, n: count }))) return false;
    s.setFitsDB(prev => removeTagEverywhere(prev, name));
    setTagColors(prev => { const { [tagKey(name)]: _gone, ...rest } = prev ?? {}; return rest; });
    return true;
  };
  const tagMenu = (tag) => [
    { label: `${t("Edit")}…`, onSelect: () => setTagEdit(tag.name) },
    { divider: true },
    { label: t("Delete tag"), danger: true, onSelect: () => deleteTag(tag.name, tag.count) },
  ];
  const tagDot = (name) => <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 99, flex: "none", background: colorForTag(name, tagColors), display: "inline-block", marginRight: 8 }} />;
  const tagsSection = () => {
    const isOpen = open.has("tags");
    return (
      <div role="group" aria-label={t("Tags")} style={{ borderBottom: `1px solid ${C.border}`, paddingBottom: isOpen ? 4 : 0 }}>
        <TreeRow depth={0} open={isOpen} label={<span style={{ fontWeight: 500 }}>{t("Tags")}</span>} sub={String(tagList.length)} onClick={() => toggle("tags")}
          onContextMenu={e => openCtx(e, nodeMenu("tags", isOpen))} />
        {isOpen && tagList.map(tag => {
          const key = `tag:${tag.key}`, tagOpen = open.has(key);
          return (
            <div key={key} role="group">
              <TreeRow depth={1} open={tagOpen} label={<span style={{ display: "inline-flex", alignItems: "center" }}>{tagDot(tag.name)}{tag.name}</span>} sub={String(tag.count)}
                onClick={() => toggle(key)} onContextMenu={e => openCtx(e, [{ label: tagOpen ? t("Collapse") : t("Expand"), onSelect: () => toggle(key) }, { divider: true }, ...tagMenu(tag)])} />
              {tagOpen && fitsWithTag(fitsDB, tag.name).map(r => fitRow(r.ship, r.fit, 2, true, tag.name))}
            </div>
          );
        })}
      </div>
    );
  };
  const tagFitRec = tagFit ? fitsDB[tagFit.ship]?.find(f => f.id === tagFit.id) : null;
  const tagEditRec = tagEdit ? tagList.find(x => tagKey(x.name) === tagKey(tagEdit)) : null;
  const tagDialogs = <>
    {tagFitRec && <FitTagsDialog fit={tagFitRec} allNames={tagNames} colors={tagColors} onToggle={name => toggleFitTag(tagFit.ship, tagFit.id, name)} onClose={() => setTagFit(null)} />}
    {tagEditRec && <TagEditDialog key={tagEditRec.key} tag={tagEditRec.name} count={tagEditRec.count} allNames={tagNames} colors={tagColors}
      onRename={to => renameTagTo(tagEditRec.name, to)} onColor={p => setTagColors(prev => setTagColor(prev, tagEditRec.name, p))}
      onDelete={() => { if (deleteTag(tagEditRec.name, tagEditRec.count)) setTagEdit(null); }} onClose={() => setTagEdit(null)} />}
  </>;

  // `withShip`: say which hull, for a row outside its hull's branch (Recent fits, a tag's fits).
  // `hideTag`: the tag whose branch this row is in, which its row needn't repeat.
  // `fam` (forks, as the phone's FitRow): `forkToggle` {n, open, onToggle} is a family root's
  // "N forks" chip, `forkNote` names a fork's parent when that is not the root, `dim` marks a root
  // a search brought in only as context.
  const fitRow = (ship, fit, depth, withShip = false, hideTag = null, fam = {}) => {
    const tags = tagsOf(fit).filter(x => !hideTag || tagKey(x) !== tagKey(hideTag));
    const on = s.activeFit?.ship === ship && s.activeFit?.fitName === fit.name;
    // A fit can be listed more than once (its hull, Recent fits, each of its tags). Only the row
    // Rename was picked on becomes the field: two autofocused fields would take focus from each
    // other, and the blur ended the rename before a key was typed.
    const at = hideTag ? `tag:${hideTag}` : withShip ? "recent" : "hull";
    if (renaming?.ship === ship && renaming?.id === fit.id && renaming.at === at) return (
      <div key={fit.id} style={{ padding: `2px 10px 2px ${10 + depth * INDENT + 16}px` }}>
        <input autoFocus defaultValue={fit.name} aria-label={t("Fit name")}
          onKeyDown={e => { if (e.key === "Enter") rename(ship, fit.id, e.target.value); if (e.key === "Escape") setRenaming(null); }}
          onBlur={e => rename(ship, fit.id, e.target.value)}
          style={{ width: "100%", height: 24, boxSizing: "border-box", padding: "0 8px", borderRadius: 5, fontSize: 13.5, background: C.bg, border: `1px solid ${C.accent}`, color: C.text, outline: "none" }} />
      </div>
    );
    const actions = [
      { label: t("Open"), onSelect: () => s.loadFit(ship, fit.name) },
      { label: t("Open in New Tab"), onSelect: () => s.openFitInNewTab(ship, fit.name) },
      { label: t("Rename"), onSelect: () => setRenaming({ ship, id: fit.id, at }) },
      { label: t("Duplicate"), onSelect: () => duplicate(ship, fit) },
      { label: t("Fork"), onSelect: () => duplicate(ship, fit, true) },
      // The phone's "Fork of …" link under the fit name: the way back up a family.
      parentOf(fitsDB[ship], fit) && { label: t("Open the fit this was forked from"), onSelect: () => s.loadFit(ship, parentOf(fitsDB[ship], fit).name) },
      parentOf(fitsDB[ship], fit) && { label: t("Promote {name} over {parent}", { name: fit.name, parent: parentOf(fitsDB[ship], fit).name }),
        onSelect: () => s.setFitsDB(prev => ({ ...prev, [ship]: promoteFork(prev[ship], fit) })) },
      { label: `${t("Compare with…")}`, onSelect: () => setComparing({ ship, id: fit.id }) },
      { label: `${t("Tags")}…`, onSelect: () => setTagFit({ ship, id: fit.id }) },
      { label: t("Ship info"), icon: eveIcon(tidByName(ship), 32), onSelect: () => insp.inspect(typeTarget(tidByName(ship)), "info") },
      { divider: true },
      { label: t("Delete"), danger: true, onSelect: () => remove(ship, fit) },
    ];
    // A fit is the one tree item where a single click acts: opening it IS selecting it, as in
    // pyfa's ship browser. Right click carries the rest.
    return (
      <div key={fit.id} style={{ display: "flex", alignItems: "center", opacity: fam.dim ? 0.6 : 1 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <TreeRow depth={depth} leaf selected={on} icon={eveIcon(tidByName(ship), 32)} iconSize={24} onClick={() => s.loadFit(ship, fit.name)}
            label={<>
              <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{withShip ? <><span style={{ color: C.textMid }}>{ship}</span> {fit.name}</> : fit.name}</span>
              {/* The phone's subtitle. `modified` is a string baked at save time, shown as stored. */}
              {(fit.modified || fam.forkNote) && <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", fontSize: 11.5, color: C.textMute, marginTop: 1 }}>
                {[fam.forkNote && t("Fork of {name}", { name: fam.forkNote }), fit.modified && t("Modified {date}", { date: fit.modified })].filter(Boolean).join(" · ")}</span>}
              {/* Its tags, as the phone's row shows them; the "+" opens its Tags… dialog. */}
              {(tags.length > 0 || on || fam.forkToggle) && <span style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 3 }}>
                {fam.forkToggle && <TagChip name={`${fam.forkToggle.open ? "▾" : "▸"} ${t({ one: "{n} fork", other: "{n} forks" }, { n: fam.forkToggle.n })}`}
                  color={C.accent} onClick={e => { e.stopPropagation(); fam.forkToggle.onToggle(); }} />}
                {tags.map(x => <TagChip key={x} name={x} color={colorForTag(x, tagColors)} />)}
                {(tags.length > 0 || on) && <TagChip name={tags.length ? "+" : `+ ${t("Tag")}`} color={C.textMid} dim onClick={e => { e.stopPropagation(); setTagFit({ ship, id: fit.id }); }} />}
              </span>}
            </>}
            onContextMenu={e => openCtx(e, actions)} title={t("Click to open · right-click for more · drag onto Projected or Command")} drag={fitDragProps(ship, fit.name)} />
        </div>
        <Menu label="⋯" ariaLabel={t("Fit actions")} buttonStyle={{ height: 22, padding: "0 6px", color: C.textMid }} items={actions} />
      </div>
    );
  };
  // A hull's menu: a fit of it, and its info (the Ship info sheet, in a window of its own).
  const hullMenu = (sh, extra) => [
    { heading: sh.name },
    { label: t("New Fit"), onSelect: () => createFit(sh.name) },
    { label: t("Show info"), icon: eveIcon(sh.typeID, 32), onSelect: () => insp.inspect(typeTarget(sh.typeID), "info") },
    extra && { divider: true }, extra,
  ];
  // A category's: open or shut it, or shut every one.
  const nodeMenu = (key, isOpen) => [
    { label: isOpen ? t("Collapse") : t("Expand"), onSelect: () => toggle(key) },
    { label: t("Collapse all"), disabled: open.size === 0, onSelect: () => setOpen(new Set()) },
  ];
  const hullRow = (sh, depth) => {
    const key = `ship:${sh.name}`, fits = fitsDB[sh.name] ?? [], isOpen = open.has(key);
    return (
      <div key={key} role="group">
        <TreeRow depth={depth} open={isOpen} label={sh.name} icon={eveIcon(sh.typeID, 32)} iconSize={24} sub={fits.length ? String(fits.length) : null} onClick={() => toggle(key)}
          onContextMenu={e => openCtx(e, hullMenu(sh, isOpen ? { label: t("Collapse"), onSelect: () => toggle(key) } : { label: t("Expand"), onSelect: () => toggle(key) }))} />
        {isOpen && <>
          {/* As families (lib/fit-lineage.js), the phone's rule: forks one level in under their root,
              shut until opened unless the open fit is one of them. */}
          {families(fits).map(({ root, forks }) => {
            const key = `${sh.name}:${root.uid ?? root.id}`;
            const famOpen = openFams[key] ?? forks.some(x => s.activeFit?.ship === sh.name && s.activeFit?.fitName === x.fit.name);
            return (
              <Fragment key={root.id}>
                {fitRow(sh.name, root, depth + 1, false, null, forks.length ? { forkToggle: { n: forks.length, open: famOpen, onToggle: () => setOpenFams(p => ({ ...p, [key]: !famOpen })) } } : {})}
                {famOpen && forks.map(({ fit: f, parent }) => fitRow(sh.name, f, depth + 2, false, null, { forkNote: parent && parent !== root ? parent.name : null }))}
              </Fragment>
            );
          })}
          <TreeRow depth={depth + 1} leaf label={<span style={{ color: C.accent }}>+ {t("New Fit")}</span>} onClick={() => createFit(sh.name)}
            onContextMenu={e => openCtx(e, hullMenu(sh))} />
        </>}
      </div>
    );
  };
  const nodeRow = (n, depth) => {
    const key = `node:${n.key}`, isOpen = open.has(key);
    const count = shipsUnder(n).reduce((a, sh) => a + (fitsDB[sh.name]?.length ?? 0), 0);
    return (
      <div key={key} role="group">
        <TreeRow depth={depth} open={isOpen} label={<span style={{ fontWeight: depth === 0 ? 500 : 400 }}>{n.label}</span>} sub={count ? String(count) : null} onClick={() => toggle(key)}
          onContextMenu={e => openCtx(e, nodeMenu(key, isOpen))} />
        {isOpen && <>{(n.children ?? []).map(c => nodeRow(c, depth + 1))}{(n.ships ?? []).map(sh => hullRow(sh, depth + 1))}</>}
      </div>
    );
  };

  // The phone's search (FittingsScreen): hulls through nameMatchesQuery, so initialisms work (BNI is
  // the Brutix Navy Issue, ONI both Navy Issue hulls), and fits by name or tag. Each list is ranked
  // with searchScore, so "raven" leads with the Raven rather than Raven Navy Issue.
  //
  // Deferred like the Market pane's, and the fit list is capped: "f" matches every saved fit, and
  // laying out 1,500 rows on one keystroke froze the window for over a second on a big library.
  const dSearch = useDeferredValue(search);
  const q = dSearch.trim().toLowerCase();
  const { hits, moreHits, hitKeys, shipHits } = useMemo(() => {
    if (!q) return { hits: [], moreHits: 0, hitKeys: new Set(), shipHits: [] };
    const ranked = (rows, nameOf) => rows.map((r, i) => ({ r, i, sc: searchScore(nameOf(r), dSearch) }))
      .sort((a, b) => b.sc - a.sc || nameOf(a.r).length - nameOf(b.r).length || a.i - b.i).map(x => x.r);
    const all = ranked(Object.entries(fitsDB).flatMap(([ship, fits]) =>
      fits.filter(f => f.name.toLowerCase().includes(q) || tagsOf(f).some(tag => tag.toLowerCase().includes(q))).map(fit => ({ ship, fit }))), h => h.fit.name);
    return { hits: all.slice(0, FIT_HIT_CAP), moreHits: Math.max(0, all.length - FIT_HIT_CAP), hitKeys: new Set(all.map(h => `${h.ship}:${h.fit.id}`)),
      shipHits: ranked(tree.flatMap(n => shipsUnder(n)).filter(sh => nameMatchesQuery(sh.name, dSearch)), sh => sh.name).slice(0, 60) };
  }, [q, dSearch, fitsDB, tree]);
  // Fit hits as their families, the phone's rule (lib/fit-lineage.js searchFamily): a matching fit
  // brings the forks below it, a matching fork brings its root dimmed, and a family shows once, at
  // its best-ranked hit.
  const hitFamilies = () => {
    const famsOf = new Map(), shown = new Set();
    return hits.map(h => {
      if (!famsOf.has(h.ship)) famsOf.set(h.ship, families(fitsDB[h.ship]));
      const fam = famsOf.get(h.ship).find(F => F.root === h.fit || F.forks.some(x => x.fit === h.fit));
      if (!fam || shown.has(fam)) return null;
      shown.add(fam);
      const block = searchFamily(fam, f => hitKeys.has(`${h.ship}:${f.id}`));
      if (!block) return null;
      return (
        <Fragment key={`fam:${h.ship}:${block.root.id}`}>
          {fitRow(h.ship, block.root, 0, false, null, { dim: block.rootDim })}
          {block.forks.map(({ fit: f, parent }) => fitRow(h.ship, f, 1, false, null, { forkNote: parent && parent !== block.root ? parent.name : null }))}
        </Fragment>
      );
    });
  };
  // The fits you opened last (the session's recentFits, newest first), above the tree; a toggle hides
  // them and is remembered. Each is a normal fit row, labelled with its hull since it sits outside it.
  const [showRecent, setShowRecent] = useState(() => { try { return localStorage.getItem(RECENT_KEY) !== "0"; } catch { return true; } });
  const flipRecent = () => setShowRecent(v => { try { localStorage.setItem(RECENT_KEY, v ? "0" : "1"); } catch { /* private mode */ } return !v; });
  const [webNoteHidden, setWebNoteHidden] = useState(() => { try { return localStorage.getItem(WEB_NOTE_KEY) === "1"; } catch { return false; } });
  const hideWebNote = () => { setWebNoteHidden(true); try { localStorage.setItem(WEB_NOTE_KEY, "1"); } catch { /* private mode */ } };
  const recent = (s.recentFits ?? []).map(r => ({ ship: r.ship, fit: (fitsDB[r.ship] ?? []).find(f => (r.id != null && f.id === r.id) || f.name === r.name) }))
    .filter((r, i, all) => r.fit && all.findIndex(o => o.fit && o.ship === r.ship && o.fit === r.fit) === i);
  return (
    <>
      <SearchBox value={search} onChange={setSearch} placeholder={t("Search ships and fits")} />
      <div role="tree" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {!q && recent.length > 0 && (
          <div role="group" aria-label={t("Recent fits")} style={{ borderBottom: `1px solid ${C.border}`, paddingBottom: showRecent ? 4 : 0 }}>
            <TreeRow depth={0} open={showRecent} label={<span style={{ fontWeight: 500 }}>{t("Recent fits")}</span>} sub={String(recent.length)} onClick={flipRecent}
              title={showRecent ? t("Hide recent fits") : t("Show recent fits")}
              onContextMenu={e => openCtx(e, [{ label: showRecent ? t("Hide recent fits") : t("Show recent fits"), onSelect: flipRecent }])} />
            {showRecent && recent.map(r => fitRow(r.ship, r.fit, 1, true))}
          </div>
        )}
        {/* Hidden until something is tagged, as on the phone: an empty section is just chrome. */}
        {!q && tagList.length > 0 && tagsSection()}
        {q
          ? <>{shipHits.map(sh => hullRow(sh, 0))}{hitFamilies()}
              {moreHits > 0 && <div style={{ padding: "6px 12px", fontSize: 12, color: C.textMute }}>{t("{n} more fits match. Keep typing to narrow it down.", { n: moreHits })}</div>}
              {!shipHits.length && !hits.length && <div style={{ padding: "10px 12px", fontSize: 13, color: C.textMid }}>{t("No ships or fits found")}</div>}</>
          : tree.map(n => nodeRow(n, 0))}
      </div>
      {/* The browser build only: one quiet line under the tree pointing at the installed app, until dismissed. */}
      {IS_WEB && !webNoteHidden && (
        <div style={{ flex: "none", display: "flex", alignItems: "flex-start", gap: 6, padding: "6px 8px 6px 12px", borderTop: `1px solid ${C.border}` }}>
          <DesktopAppNote style={{ flex: 1 }}>{t("Axis in your browser. The desktop app adds EVE character login.")}</DesktopAppNote>
          <button type="button" onClick={hideWebNote} aria-label={t("Dismiss")} title={t("Dismiss")}
            style={{ flex: "none", width: 18, height: 18, padding: 0, border: "none", background: "transparent", color: C.textMute, cursor: "pointer", fontSize: 12, lineHeight: "18px" }}>✕</button>
        </div>
      )}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={() => setCtx(null)} />}
      {tagDialogs}
      {/* The phone's compare sheet (components/CompareSheet.jsx), as a centred dialog. */}
      {comparing && (() => {
        const f = fitsDB[comparing.ship]?.find(x => x.id === comparing.id);
        return f && <CompareSheet dialog ship={comparing.ship} fit={f} fitsDB={fitsDB} sourceSkills={s.sourceSkills} factorInReload={s.factorInReload}
          initialOther={defaultCompareTarget(fitsDB, comparing.ship, f)}
          onPromote={p => s.setFitsDB(prev => ({ ...prev, [comparing.ship]: promoteFork(prev[comparing.ship], p) }))}
          onClose={() => setComparing(null)} />;
      })()}
    </>
  );
}

// `modeRequest` ({mode, n, focus}): switch to that mode now — the header's "+" asks for Ships,
// Ctrl+Space for "toggle" (pyfa's ship/market switch) — and with `focus`, put the cursor in the
// search box (Ctrl+F). With `rack`, the Market pane switches to that rack (an empty slot's double-click).
export default function DeskBrowser({ s, ship, cs, adderRef, remoteAdd, modeRequest }) {
  const [mode, setMode] = useState("ships");
  const rootRef = useRef(null);
  useEffect(() => {
    if (modeRequest?.mode === "toggle") setMode(m => (m === "ships" ? "market" : "ships"));
    else if (modeRequest?.mode) setMode(modeRequest.mode);
    // Two frames: a request that also switches to Market has to wait for that pane to mount.
    if (modeRequest?.focus) requestAnimationFrame(() => requestAnimationFrame(() => { const el = rootRef.current?.querySelector("[data-desk-search]"); el?.focus(); el?.select?.(); }));
  }, [modeRequest?.n]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={rootRef} style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div role="tablist" style={{ display: "flex", margin: "8px 10px 0", border: `1px solid ${C.borderStrong}`, borderRadius: 6, overflow: "hidden", flex: "none" }}>
        {[["market", t("Market")], ["ships", t("Ships")]].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
            style={{ flex: 1, height: 28, border: "none", cursor: "pointer", fontSize: 13.5, fontWeight: 500,
                     background: mode === id ? C.accentLight : "transparent", color: mode === id ? C.accent : C.textMid }}>{label}</button>
        ))}
      </div>
      {mode === "market" ? <MarketPane s={s} ship={ship} cs={cs} adderRef={adderRef} remoteAdd={remoteAdd} request={modeRequest?.rack || modeRequest?.dest || modeRequest?.show != null ? modeRequest : null} /> : <ShipsPane s={s} />}
    </div>
  );
}
