import { createContext, useContext, useEffect, useRef, useState } from "react";
import { C } from "../theme.js";
import { t } from "../lib/i18n.js";
import { currentDrag, draggedItem, isItemDrag, currentFitDrag, draggedFit, isFitDrag } from "./items.js";

// The app's item operations (items.js addItem with this window's session, stats and Fitting
// window wired in), for any window to add to or take drops for. Provided by DesktopApp's
// useWindowContents, so a popped-out window gets one too.
//
// value: {add(item, to?, extra?), accepts(to, item), browse(to, {slot}?), showInMarket(typeID), fillCargo(item), hasFighters}

const NOOP = { add: () => null, accepts: () => false, browse: () => {}, showInMarket: () => {}, fillCargo: () => 0, hasFighters: false };
export const ItemsContext = createContext(NOOP);
export const useItems = () => useContext(ItemsContext);

/**
 * Make a window (or a row) a drop target for browser items. `to` is the destination ("drones",
 * "cargo", ...); `extra` goes to addItem (a row passes `only` to load a charge into itself).
 * Returns {props, over, ok}: spread props on the element; `over` is true while an item hovers, `ok`
 * whether that item would be taken. Drags that are not items (files, text) are left alone.
 */
//
// `move` ({accepts(from), run(from)}) takes an item dragged out of the fit itself (dragProps' `from`):
// the Fitting window takes a cargo stack and fits one of it. Without it, or for a `from` it does not
// accept, such an item is refused, never added as a copy. One from another OS window (no remembered
// drag here) is refused too: that window's fit is not this one's.
export function useItemDrop(to, extra, move = null) {
  const items = useItems();
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  // No remembered item means the drag started in another OS window (a popped-out Browser), whose
  // module state this window cannot see: let it over, and judge it at drop time from the payload.
  const okFor = () => {
    const it = currentDrag();
    if (it?.from) return !!move?.accepts(it.from);
    return !it || items.accepts(to, it);
  };
  const props = {
    onDragEnter: (e) => { if (!isItemDrag(e)) return; depth.current++; setOver(true); },
    onDragLeave: (e) => { if (!isItemDrag(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDragOver: (e) => {
      if (!isItemDrag(e)) return;
      // An inner target (a module row) claims the drop first; the window under it then stays quiet.
      if (e.defaultPrevented) return;
      // A move's effect has to match dragProps' effectAllowed, or the browser refuses the drop.
      if (okFor()) { e.preventDefault(); e.dataTransfer.dropEffect = currentDrag()?.from ? "move" : "copy"; } else e.dataTransfer.dropEffect = "none";
    },
    onDrop: (e) => {
      depth.current = 0; setOver(false);
      if (!isItemDrag(e) || e.defaultPrevented) return;
      const it = draggedItem(e);
      if (it?.from) {
        if (!currentDrag()?.from || !move?.accepts(it.from)) return;
        e.preventDefault();
        move.run(it.from);
        return;
      }
      if (!it || !items.accepts(to, it)) return;
      e.preventDefault();
      items.add(it, to, extra);
    },
  };
  return { props, over, ok: over && okFor() };
}

// A Fitting window row held over the Cargo window. The table drags its rows with pointer events, not
// HTML drag and drop (a native drag would end its reorder), so the Cargo window cannot see the drag
// itself: FitTable says when a row is over it, and the Cargo window draws its drop hint from that.
let rowOverCargo = false;
const rowOverSubs = new Set();
export function setRowOverCargo(v) {
  if (v === rowOverCargo) return;
  rowOverCargo = v;
  rowOverSubs.forEach(f => f(v));
}
export function useRowOverCargo() {
  const [v, setV] = useState(rowOverCargo);
  useEffect(() => { rowOverSubs.add(setV); return () => { rowOverSubs.delete(setV); }; }, []);
  return v;
}
// What the Cargo window marks itself with, for FitTable to find under the pointer.
export const CARGO_DROP_ATTR = "data-cargo-drop";

/**
 * A drop target for saved fits dragged from the ship browser (Projected, Command). `accept(ship,
 * fitName)` decides, `onDrop(ship, fitName)` adds. Same {props, over, ok} as useItemDrop, so the
 * same DropHint draws it.
 */
export function useFitDrop(accept, onDrop) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const okFor = () => { const f = currentFitDrag(); return !f || accept(f.ship, f.fitName); };
  const props = {
    onDragEnter: (e) => { if (!isFitDrag(e)) return; depth.current++; setOver(true); },
    onDragLeave: (e) => { if (!isFitDrag(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDragOver: (e) => { if (!isFitDrag(e)) return; if (okFor()) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } else e.dataTransfer.dropEffect = "none"; },
    onDrop: (e) => {
      depth.current = 0; setOver(false);
      if (!isFitDrag(e)) return;
      const f = draggedFit(e);
      if (!f || !accept(f.ship, f.fitName)) return;
      e.preventDefault();
      onDrop(f.ship, f.fitName);
    },
  };
  return { props, over, ok: over && okFor() };
}

/** The outline a drop target shows while an item is over it: accent if it takes it, muted if not. */
export function DropHint({ over, ok, label }) {
  if (!over) return null;
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 2, zIndex: 50, pointerEvents: "none", borderRadius: 6,
                                     border: `2px dashed ${ok ? C.accent : C.borderStrong}`, background: ok ? `${C.accent}14` : "transparent",
                                     display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <span style={{ margin: 8, padding: "3px 10px", borderRadius: 10, fontSize: 12, background: C.surface, border: `1px solid ${ok ? C.accent : C.borderStrong}`,
                     color: ok ? C.accent : C.textMid }}>{ok ? label : t("Can't go here")}</span>
    </div>
  );
}
