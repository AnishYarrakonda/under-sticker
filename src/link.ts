import { SAN_JOSE_STATE, type Mode } from "./data.ts";

/** Everything worth sharing lives in the address, so a result can be sent to a parent or reopened later. */
export type View = { mode: Mode; band: number; homeId: number; admit: number; major: string | null; adjust: boolean; openId: number | null; saved: number[] };

const START: View = { mode: "cost", band: 2, homeId: SAN_JOSE_STATE, admit: 0, major: null, adjust: false, openId: null, saved: [] };

export function readLink(search: string): View {
  const q = new URLSearchParams(search);
  const pick = <T,>(value: T, allowed: readonly T[], other: T) => (allowed.includes(value) ? value : other);
  const id = (name: string) => (/^\d{6}$/.test(q.get(name) ?? "") ? Number(q.get(name)) : null);
  return {
    mode: pick<Mode>(q.get("show") as Mode, ["cost", "pay", "both"], START.mode),
    band: pick(Number(q.get("income")) - 1, [0, 1, 2, 3, 4], START.band),
    homeId: id("home") ?? START.homeId,
    admit: pick(Number(q.get("admit")) / 100, [0, 0.25, 0.5], 0),
    major: /^\d{4}$/.test(q.get("major") ?? "") ? q.get("major") : null,
    adjust: q.get("living") === "1",
    openId: id("college"),
    saved: [...new Set((q.get("saved") ?? "").split("-").filter((s) => /^\d{6}$/.test(s)).map(Number))],
  };
}

export function writeLink(v: View): string {
  const q = new URLSearchParams();
  if (v.mode !== START.mode) q.set("show", v.mode);
  if (v.band !== START.band) q.set("income", String(v.band + 1));
  if (v.homeId !== START.homeId) q.set("home", String(v.homeId));
  if (v.admit) q.set("admit", String(v.admit * 100));
  if (v.major) q.set("major", v.major);
  if (v.adjust) q.set("living", "1");
  if (v.openId) q.set("college", String(v.openId));
  if (v.saved.length) q.set("saved", v.saved.join("-"));
  const s = q.toString();
  return s ? "?" + s : "/";
}
