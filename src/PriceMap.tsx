import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as GlMap } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { money, type College, type Mode, type Price, type Standing } from "./data";
import { roll } from "./Rolling";

type Props = {
  colleges: College[]; home: College; mode: Mode; visible: Set<number>;
  /** The number shown on a college's tag, and whether it beats the home college. */
  value: (c: College) => Price; standing: (c: College) => Standing;
  active: number | null; focus: College | null;
  onHover: (id: number | null) => void; onPick: (id: number) => void;
};
type Tag = { marker: maplibregl.Marker; el: HTMLButtonElement; label: HTMLSpanElement; value: number | null; stop: () => void };

maplibregl.setWorkerUrl(workerUrl);

const LOWER_48: [[number, number], [number, number]] = [[-124.8, 25.2], [-67, 49.2]];
const MAX_TAGS = 90;

export default function PriceMap(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GlMap | null>(null);
  const tags = useRef(new Map<number, Tag>());
  const props = useRef(p);
  props.current = p;
  /** Where the map was before a college was opened. */
  const before = useRef<{ center: maplibregl.LngLat; zoom: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let m: GlMap;
    try {
      m = new maplibregl.Map({
        container: box.current!, style: "https://tiles.openfreemap.org/styles/positron",
        bounds: LOWER_48, fitBoundsOptions: { padding: 24 }, minZoom: 1.5, maxZoom: 15,
        attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
      });
    } catch { setFailed(true); return; }
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("style.load", () => {
      for (const l of m.getStyle().layers) {
        if (l.type === "background") m.setPaintProperty(l.id, "background-color", "#f3f1ec");
        if (l.type === "fill" && /water/.test(l.id)) m.setPaintProperty(l.id, "fill-color", "#c9dfe8");
        if (l.type === "fill" && /(wood|park)/.test(l.id)) m.setPaintProperty(l.id, "fill-color", "#dfe9d6");
      }
      m.addSource("dots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({
        id: "dots", type: "circle", source: "dots",
        layout: { "circle-sort-key": ["get", "rank"] },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3.2, 8, 6],
          "circle-color": ["match", ["get", "state"], "under", "#0b6b3a", "over", "#ffffff", "#c9c7c0"],
          "circle-stroke-color": ["match", ["get", "state"], "under", "#ffffff", "#8b8981"],
          "circle-stroke-width": 1,
        },
      });
      setReady(true);
    });
    m.on("moveend", () => layout());
    m.on("click", "dots", (e) => { const id = e.features?.[0]?.properties?.id; if (id) props.current.onPick(id); });
    m.on("mousemove", "dots", (e) => { m.getCanvas().style.cursor = "pointer"; props.current.onHover(e.features?.[0]?.properties?.id ?? null); });
    m.on("mouseleave", "dots", () => { m.getCanvas().style.cursor = ""; props.current.onHover(null); });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); tags.current.clear(); m.remove(); };
  }, []);

  /** Chooses which colleges get a full tag. The rest stay dots. */
  function layout() {
    const m = map.current;
    if (!m || !m.getSource("dots")) return;
    const { colleges, home, visible, active, value, standing } = props.current;
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const order = colleges.filter((c) => visible.has(c.id) || c.id === home.id);
    const weight = (c: College) => c.id === home.id ? 3e6 : c.id === active ? 2e6
      : (standing(c) === "under" && props.current.mode !== "cost" ? 5e5 : 0) + c.sticker;
    order.sort((a, b) => weight(b) - weight(a));
    const taken: [number, number, number][] = [], show = new Set<number>();
    for (const c of order) {
      if (show.size >= MAX_TAGS) break;
      const { x, y } = m.project([c.lon, c.lat]);
      if (x < 30 || y < 26 || x > w - 30 || y > h - 12) continue;
      const forced = c.id === home.id || c.id === active;
      if (!forced && x < 330 && y < 84) continue;
      if (!forced && (x > w - 60 && y < 110 || taken.some(([tx, ty, reach]) => Math.abs(tx - x) < reach && Math.abs(ty - y) < 31))) continue;
      if (!forced && value(c).kind === "unknown") continue;
      taken.push([c.id === home.id ? Math.max(x, 96) : x, y, c.id === home.id ? 130 : 70]); show.add(c.id);
    }
    for (const [id, t] of tags.current) if (!show.has(id)) { t.stop(); t.marker.remove(); tags.current.delete(id); }
    for (const c of colleges) if (show.has(c.id)) paint(c, m);
    // Keep a wide tag from running off the side of the map.
    for (const [id, t] of tags.current) {
      const c = colleges.find((k) => k.id === id)!, half = t.el.offsetWidth / 2, x = m.project([c.lon, c.lat]).x;
      t.marker.setOffset([Math.round(Math.max(0, half + 8 - x) - Math.max(0, x + half + 8 - w)), -4]);
    }
    (m.getSource("dots") as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: order.filter((c) => !show.has(c.id)).map((c) => ({
        type: "Feature", geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        properties: { id: c.id, state: standing(c), rank: standing(c) === "under" ? 2 : standing(c) === "over" ? 1 : 0 },
      })),
    });
  }

  function paint(c: College, m: GlMap) {
    const { home, active, standing } = props.current;
    let t = tags.current.get(c.id);
    if (!t) {
      const el = document.createElement("button"), label = document.createElement("span");
      el.type = "button"; el.append(label);
      el.onclick = (e) => { e.stopPropagation(); props.current.onPick(c.id); };
      el.onmouseenter = () => props.current.onHover(c.id);
      el.onmouseleave = () => props.current.onHover(null);
      t = { el, label, value: null, stop: () => {}, marker: new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([c.lon, c.lat]).addTo(m) };
      tags.current.set(c.id, t);
    }
    const price = props.current.value(c), isHome = c.id === home.id;
    const text = price.kind === "price" ? money(price.value) : "Can't tell";
    t.el.setAttribute("aria-label", `${c.name}, ${text}`);
    for (const k of ["under", "over", "unknown"]) t.el.classList.toggle(`tag-${k}`, !isHome && standing(c) === k);
    t.el.classList.add("tag");
    t.el.classList.toggle("tag-home", isHome);
    t.el.classList.toggle("tag-active", c.id === active);
    t.el.style.zIndex = c.id === active ? "4" : isHome ? "3" : standing(c) === "under" ? "2" : "1";
    t.stop();
    const label = t.label, lead = isHome ? shortName(c.name) + " " : "";
    if (price.kind === "price") {
      const tag = t;
      t.stop = roll(t.value ?? price.value, price.value, (n) => { tag.value = n; label.textContent = lead + money(n); });
    } else { t.value = null; label.textContent = lead + "Can't tell"; }
  }

  useEffect(() => { if (ready) layout(); }, [ready, p.colleges, p.home, p.visible, p.active, p.value, p.standing]);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    if (!p.focus) { if (before.current) m.easeTo({ ...before.current, duration: 900 }); before.current = null; return; }
    before.current ??= { center: m.getCenter(), zoom: m.getZoom() };
    map.current!.easeTo({ center: [p.focus.lon, p.focus.lat], zoom: Math.max(map.current!.getZoom(), 6.5), duration: 900 });
  }, [ready, p.focus]);

  return (
    <div className="map" ref={box} role="region" aria-label="Map of colleges">
      {!ready && !failed && <div className="map-wait" />}
      {failed && <p className="map-failed">The map needs WebGL, which this browser has turned off. The list still works.</p>}
    </div>
  );
}

export const shortName = (n: string) =>
  n.replace(/^The University of Texas at /, "UT ").replace("California State Polytechnic University-", "Cal Poly ").replace(/^Virginia Polytechnic.*/, "Virginia Tech").replace(/^California State University-/, "Cal State ").replace(/^University of California-/, "UC ").replace(/ State University\b.*$/, " State").replace(/^University of /, "U of ").replace(/-(Main Campus|Ann Arbor|College Station)$/, "");
