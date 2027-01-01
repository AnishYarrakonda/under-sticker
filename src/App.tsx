import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bookmark, ChevronDown, ExternalLink, Printer, Search } from "lucide-react";
import {
  BANDS, compare, getJson, inText, listPrice, majorName, money, ordinal, payFor, percent, priceFor, PRICE_YEARS, SAN_JOSE_STATE,
  type College, type Living, type Mode, type Price, type Program,
} from "./data";
import PriceMap, { shortName } from "./PriceMap";
import Rolling from "./Rolling";
import Popover from "./Popover";
import MajorSearch from "./MajorSearch";
import { readLink, writeLink } from "./link";

const PAGE = 20, GROUP = 6;
const ADMIT = [{ v: 0, t: "Any admit rate" }, { v: 0.25, t: "Admits 25% or more" }, { v: 0.5, t: "Admits 50% or more" }];
const MODES: { id: Mode; label: string }[] = [{ id: "cost", label: "Costs less" }, { id: "pay", label: "Earns more" }, { id: "both", label: "Both" }];

const LOW_GRAD = 0.4;
const first = readLink(location.search);
history.scrollRestoration = "manual";

export default function App() {
  const [colleges, setColleges] = useState<College[] | null>(null);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [living, setLiving] = useState<Living>({});
  const [adjust, setAdjust] = useState(first.adjust);
  const [broken, setBroken] = useState(false);
  const [mode, setMode] = useState<Mode>(first.mode);
  const [band, setBand] = useState(first.band);
  const [homeId, setHomeId] = useState(first.homeId);
  const [admit, setAdmit] = useState(first.admit);
  const [major, setMajor] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(first.openId);
  const [saved, setSaved] = useState<number[]>(first.saved);
  const [shownIn, setShownIn] = useState<Record<string, number>>({});
  const left = useRef<HTMLElement>(null);

  useEffect(() => {
    Promise.all([getJson<College[]>("/data/colleges.json"), getJson<Program[]>("/data/programs.json"), getJson<Living>("/data/living.json")])
      .then(([c, p, l]) => {
        const known = new Set(c.map((x) => x.id)), m = p.findIndex((x) => x.cip === first.major);
        setMajor(m < 0 ? null : m);
        setHomeId((id) => (c.some((x) => x.id === id && x.public) ? id : SAN_JOSE_STATE));
        setOpenId((id) => (id && known.has(id) ? id : null));
        setSaved((ids) => ids.filter((id) => known.has(id)));
        setLiving(l); setPrograms(p); setColleges(c);
      })
      .catch(() => setBroken(true));
  }, []);
  useEffect(() => setShownIn({}), [mode, band, homeId, admit, major]);
  // The address follows the view. Opening a college adds a step, so the browser's Back button returns to the list.
  const shown = useRef(first.openId);
  useEffect(() => {
    if (!colleges) return;
    const url = writeLink({ mode, band, homeId, admit, major: major === null ? null : programs[major].cip, adjust, openId, saved });
    if (openId && !shown.current) history.pushState({ opened: true }, "", url); else history.replaceState(history.state, "", url);
    shown.current = openId;
  }, [colleges, programs, mode, band, homeId, admit, major, adjust, openId, saved]);
  useEffect(() => {
    const onBack = () => { const id = readLink(location.search).openId; shown.current = id; setOpenId(id); };
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, []);

  // Opening a college shows its top. Going back returns to the same place in the list.
  const listAt = useRef(0);
  const show = (id: number | null) => { if (!openId) listAt.current = window.scrollY; if (!id && history.state?.opened) history.back(); else setOpenId(id); };
  const firstRun = useRef(true), lastOpen = useRef<number | null>(null);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    const phone = innerWidth <= 860, box = left.current!;
    const top = box.getBoundingClientRect().top + scrollY - (phone ? innerHeight * 0.44 : 0);
    window.scrollTo(0, openId ? (phone ? top : 0) : listAt.current);
    // Keyboard and screen reader users land on the college, then back on the row they came from.
    const at = openId ? box.querySelector<HTMLElement>(".detail h1") : box.querySelector<HTMLElement>(`[data-id="${lastOpen.current}"]`);
    at?.focus({ preventScroll: true });
    lastOpen.current = openId;
  }, [openId]);

  const home = colleges?.find((c) => c.id === homeId) ?? null;
  const majorPay = useMemo(() => {
    if (!colleges || major === null) return null;
    const p = programs[major];
    return new Map(p.at.map((i, k) => [colleges[i].id, { pay: p.pay[k], stay: p.stay[k] }]));
  }, [colleges, programs, major]);

  const cost = useCallback((c: College) => priceFor(c, band, home?.state ?? ""), [band, home]);
  const pay = useCallback((c: College) => payFor(c, majorPay, adjust ? living : null), [majorPay, adjust, living]);
  const standing = useCallback((c: College, m: Mode = mode) => home ? compare(m, cost(c), pay(c), cost(home), pay(home)) : "unknown", [mode, home, cost, pay]);
  const listed = useCallback((c: College) => listPrice(c, home?.state ?? ""), [home]);
  const onMap = useCallback((c: College) => standing(c), [standing]);
  const visible = useMemo(() => new Set((colleges ?? []).filter((c) => (!admit || (c.admit !== null && c.admit >= admit)) && (!majorPay || majorPay.has(c.id))).map((c) => c.id)), [colleges, admit, majorPay]);

  const view = useMemo(() => {
    if (!colleges || !home) return null;
    const pool = colleges.filter((c) => visible.has(c.id) && c.id !== home.id);
    const wins = Object.fromEntries(MODES.map((m) => [m.id, pool.filter((c) => standing(c, m.id) === "under")])) as Record<Mode, College[]>;
    const amount = (p: Price) => (p.kind === "price" ? p.value : 0);
    wins.cost.sort((a, b) => listed(b) - listed(a));
    wins.pay.sort((a, b) => amount(pay(b)) - amount(pay(a)));
    wins.both.sort((a, b) => amount(pay(b)) - amount(pay(a)));
    // When the home college has no figure there's nothing to beat, so the list falls back to the best of the rest.
    const known = (f: (c: College) => Price) => pool.filter((c) => f(c).kind === "price");
    const rest: Record<Mode, College[]> = {
      cost: cost(home).kind === "price" ? [] : known(cost).sort((a, b) => amount(cost(a)) - amount(cost(b))),
      pay: pay(home).kind === "price" ? [] : known(pay).sort((a, b) => amount(pay(b)) - amount(pay(a))),
      both: pay(home).kind === "unknown" ? known(pay).filter((c) => standing(c, "cost") === "under").sort((a, b) => amount(pay(b)) - amount(pay(a)))
        : cost(home).kind === "unknown" ? known(cost).filter((c) => standing(c, "pay") === "under").sort((a, b) => amount(cost(a)) - amount(cost(b))) : [],
    };
    const pricier = pool.filter((c) => standing(c, "pay") === "over").sort((a, b) => listed(b) - listed(a)).slice(0, 8);
    const top = [...colleges].sort((a, b) => listed(b) - listed(a)).slice(0, 50);
    const paid = colleges.map(pay).filter((p) => p.kind === "price").length, mine = pay(home);
    return { wins, pricier, rest, topUnder: top.filter((c) => visible.has(c.id) && standing(c, "cost") === "under").length, paid,
      rank: mine.kind === "price" ? colleges.filter((c) => amount(pay(c)) > mine.value).length + 1 : null };
  }, [colleges, home, visible, standing, cost, pay, listed]);

  const open = colleges?.find((c) => c.id === openId) ?? null;
  const toggleSave = (id: number) => setSaved((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  if (broken) return <p className="broken">The data didn't load. Check your connection and <button className="link" onClick={() => location.reload()}>try again</button>.</p>;

  const beaten = view?.wins[mode] ?? [], spare = view?.rest[mode] ?? [], list = beaten.length ? beaten : spare, groups = byChance(list, admit > 0);
  const mine = majorPay?.get(homeId), level = home ? living[home.state] : undefined;
  const row = (c: College, isHome = false, as: "li" | "div" = "li") => (
    <Row key={c.id} as={as} c={c} sticker={listed(c)} cost={cost(c)} pay={pay(c)} home={isHome} saved={saved.includes(c.id)}
      open={() => show(c.id)} save={() => toggleSave(c.id)} hover={setHover} />
  );

  return (
    <>
      <header className="top">
        <div className="bar">
          <a className="brand" href="/" aria-label="Under Sticker, start over"><img src="/favicon.svg" alt="" width="26" height="26" /><span>Under Sticker<small>What college costs you, and what it pays</small></span></a>
          <fieldset className="income">
            <legend>Your family's yearly income</legend>
            {BANDS.map((b, i) => (
              <label key={i} className={i === band ? "on" : ""}><input type="radio" name="income" checked={i === band} onChange={() => setBand(i)} />{b.short}</label>
            ))}
          </fieldset>
          <button className="print" aria-label={saved.length ? undefined : "Save colleges to print"} disabled={!saved.length} onClick={() => window.print()}>
            <Printer size={18} aria-hidden /><span>{saved.length ? <>Print <i>my </i>{saved.length}</> : "Save colleges to print"}</span>
          </button>
        </div>
        <div className="chips">
          {colleges && home ? <>
            <Popover className="chip" label={<><i className="swatch" />My state college: {shortName(home.name)}<ChevronDown size={16} aria-hidden /></>}>
              {(close) => <HomePicker colleges={colleges} homeId={homeId} pick={(id) => { setHomeId(id); setOpenId(null); close(); }} />}
            </Popover>
            <Popover className={"chip" + (major !== null ? " chip-on" : "")} label={<><Search size={15} aria-hidden />{major !== null ? majorName(programs[major]) : "What do you want to study?"}</>}
              onClear={major !== null ? () => setMajor(null) : undefined}>
              {(close) => <MajorSearch programs={programs} chosen={major} choose={setMajor} done={close} />}
            </Popover>
            <label className={"chip chip-select" + (admit ? " chip-on" : "")}>
              <select value={admit} onChange={(e) => setAdmit(+e.target.value)} aria-label="Admit rate">{ADMIT.map((a) => <option key={a.v} value={a.v}>{a.t}</option>)}</select>
              <ChevronDown size={16} aria-hidden />
            </label>
          </> : [200, 210, 130].map((w) => <span key={w} className="wait" style={{ width: w, height: 36 }} />)}
        </div>
      </header>

      <main>
        <section className="left" ref={left}>
          {!view || !home || !colleges ? <Waiting /> : open ? (
            <Detail c={open} home={home} band={band} cost={cost} pay={pay} living={adjust ? living : null} major={major === null ? null : programs[major]} colleges={colleges} programs={programs}
              pickMajor={(m) => { setMajor(m); setMode("pay"); }} saved={saved.includes(open.id)} save={() => toggleSave(open.id)} back={() => show(null)}  />
          ) : (
            <>
              <div className="modes" role="group" aria-label="Show colleges that beat yours on">
                {MODES.map((m) => <button key={m.id} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}<span>{view.wins[m.id].length.toLocaleString()}</span></button>)}
              </div>
              <h1>{heading(mode, beaten.length, home, cost(home), pay(home), major === null ? "" : inText(majorName(programs[major])), admit)}</h1>
              <p className="sub">{spare.length && !beaten.length ? (mode === "cost" ? "Here are the lowest prices we do have." : mode === "pay" ? "Here are the colleges whose graduates earn the most." : pay(home).kind === "unknown" ? "Here are cheaper colleges, highest pay first." : "Here are colleges that pay more, lowest price first.")
                : mode === "cost" ? (view.topUnder ? `${view.topUnder} of the 50 highest list prices in the country ${view.topUnder === 1 ? "is" : "are"} on this list.` : "None of the 50 highest list prices in the country are on this list.") + (band === 4 ? " This is the widest income group, so check your own price." : "")
                : view.rank ? `${shortName(home.name)} ranks ${ordinal(view.rank)} of ${view.paid.toLocaleString()} for pay${major !== null ? ` in ${inText(majorName(programs[major]))}` : ""}.` : "Try another major, or another college to compare with."}
                {mode === "pay" && mine?.stay != null && level && level > 105 && !adjust && ` ${mine.stay}% of these graduates work in ${home.state}, where prices run ${Math.round(level - 100)}% above average.`}</p>
              {(mode !== "cost" || adjust) && <label className="adjust"><input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} />Adjust pay for living costs</label>}
              <div className="list">
                <div className="cols"><span>College</span><span>Avg. cost<br /><s>List price</s></span><span>Pay, 5 years on</span></div>
                {row(home, true, "div")}
              {groups.map((g) => {
                const n = shownIn[g.title] ?? (groups.length > 1 ? GROUP : PAGE);
                return (
                  <section key={g.title} className="group">
                    {g.title && <h2>{g.title}<span>{g.list.length}</span></h2>}
                    <ul>{g.list.slice(0, n).map((c) => row(c))}</ul>
                    {g.list.length > n && <button className="more" onClick={() => setShownIn({ ...shownIn, [g.title]: n + PAGE })}>Show more</button>}
                  </section>
                );
              })}
              </div>
              {!beaten.length && !spare.length && <p className="empty">{empty(mode, admit, major)}</p>}
              {mode === "pay" && view.pricier.length > 0 && list.length <= PAGE && <>
                <h2 className="also">Highest list prices whose graduates earn less</h2>
                <ul>{view.pricier.map((c) => row(c))}</ul>
              </>}
              <footer>
                <p>Cost is the average price after grants for first-year students with federal aid, 2024-25. Pay is the median five years after graduating, in 2024 dollars, for graduates who had federal aid. The living cost adjustment uses state price levels from the Bureau of Economic Analysis for graduates who stay in state. Both are averages, not promises, and higher pay doesn't prove the college caused it. Source: College Scorecard, US Department of Education.</p>
                <p>Built by Anish Yarrakonda. <a href="https://github.com/AnishYarrakonda/under-sticker">Code and sources</a></p>
              </footer>
            </>
          )}
        </section>
        <section className="right">
          {colleges && home ? <PriceMap colleges={colleges} home={home} mode={mode} visible={visible} value={mode === "pay" ? pay : cost} standing={onMap} active={hover ?? openId} focus={open} onHover={setHover} onPick={show} /> : <div className="map wait" />}
          <ul className="key"><li><i className="k-under" />{{ cost: "Costs less", pay: "Earns more", both: "Wins on both" }[mode]}</li><li><i className="k-over" />{{ cost: "Costs more", pay: "Earns less", both: "Doesn't" }[mode]}</li><li><i className="k-unknown" />Can't tell</li></ul>
        </section>
      </main>
      {home && colleges && <PrintSheet list={saved.map((id) => colleges.find((c) => c.id === id)!)} home={home} band={band} cost={cost} pay={pay} adjusted={adjust} major={major === null ? null : programs[major]} />}
    </>
  );
}

const empty = (mode: Mode, admit: number, major: number | null) =>
  admit ? `No college that admits ${admit * 100}% or more ${mode === "both" ? "wins on both" : mode === "cost" ? "costs less" : "pays more"}. ${major === null ? "Pick a major, or allow any admit rate." : "Allow any admit rate, or clear the major."}`
    : major !== null ? "No other college wins here. Try another major." : "No other college wins here.";

/** Colleges a student is more likely to get into come first. */
function byChance(list: College[], filtered: boolean) {
  if (filtered) return list.length ? [{ title: "", list }] : [];
  return [
    { title: "Admit at least half of applicants", list: list.filter((c) => c.admit !== null && c.admit >= 0.5) },
    { title: "Turn away more than half", list: list.filter((c) => c.admit !== null && c.admit < 0.5) },
    { title: "Don't report an admit rate", list: list.filter((c) => c.admit === null) },
  ].filter((g) => g.list.length);
}

function heading(mode: Mode, n: number, home: College, cost: Price, pay: Price, major: string, admit: number) {
  const name = shortName(home.name), one = n === 1;
  if (mode !== "pay" && cost.kind === "unknown") return `We can't tell what ${name} costs at this income`;
  if (mode !== "cost" && pay.kind === "unknown") return `We can't tell what ${name} graduates earn${major && ` in ${major}`}`;
  const some = `${n.toLocaleString()} ${one ? "college" : "colleges"}`, chance = admit ? ` that ${one ? "admits" : "admit"} ${admit * 100}% or more` : "";
  if (mode === "pay") return `Graduates of ${some}${chance} earn more${major && ` in ${major}`} than ${name}'s`;
  const which = `${some}${major && ` with ${major}`}${chance} ${one ? "costs" : "cost"}`;
  return mode === "cost" ? `${which} families like yours less than ${name}` : `${which} less than ${name}, and ${one ? "its" : "their"} graduates earn more`;
}

function Amount({ p }: { p: Price }) { return p.kind === "price" ? <Rolling value={p.value} /> : <span className="cant">Can't tell</span>; }

function Row({ as: Tag, c, sticker, cost, pay, home, saved, open, save, hover }: { as: "li" | "div"; c: College; sticker: number; cost: Price; pay: Price; home: boolean; saved: boolean; open: () => void; save: () => void; hover: (id: number | null) => void }) {
  return (
    <Tag className={"row-c" + (home ? " row-home" : "")} onMouseEnter={() => hover(c.id)} onMouseLeave={() => hover(null)}>
      <button data-id={c.id} className="row-open" onClick={open} onFocus={() => hover(c.id)} onBlur={() => hover(null)}>
        <span className="who"><strong>{c.name}</strong><span className="muted">{home ? "Your comparison" : `${c.city}, ${c.state}`}{c.admit !== null && ` · admits ${percent(c.admit)}`}</span>{c.grad !== null && c.grad < LOW_GRAD && <span className="low">Only {percent(c.grad)} graduate</span>}</span>
        <span className="num"><b><Amount p={cost} /></b><s>{money(sticker)}</s>{cost.kind === "price" && cost.year && <span className="old">{cost.year} price</span>}</span>
        <span className="num"><b><Amount p={pay} /></b></span>
      </button>
      {!home && <button className={"save" + (saved ? " save-on" : "")} aria-pressed={saved} aria-label={`${saved ? "Remove" : "Save"} ${c.name}`} onClick={save}><Bookmark size={18} fill={saved ? "currentColor" : "none"} aria-hidden /></button>}
    </Tag>
  );
}

function HomePicker({ colleges, homeId, pick }: { colleges: College[]; homeId: number; pick: (id: number) => void }) {
  const [q, setQ] = useState("");
  const publics = useMemo(() => colleges.filter((c) => c.public).sort((a, b) => a.state.localeCompare(b.state) || b.size - a.size), [colleges]);
  const plain = (s: string) => s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
  const words = plain(q).split(/\s+/).filter(Boolean);
  const homeState = colleges.find((c) => c.id === homeId)!.state;
  const found = publics.filter((c) => words.length ? words.every((w) => plain(`${c.name} ${c.city} ${c.state}`).includes(w)) : c.state === homeState).slice(0, 60);
  return (
    <div className="picker">
      <label htmlFor="home-q">Pick a public college in your state</label>
      <input id="home-q" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, city or state, like TX" autoComplete="off" />
      <ul>{found.map((c) => <li key={c.id}><button onClick={() => pick(c.id)} aria-current={c.id === homeId}>{c.name}<span className="muted">{c.city}, {c.state}</span></button></li>)}</ul>
      {!found.length && <p className="muted">No public four-year college matches that.</p>}
    </div>
  );
}

/** The majors where this college's graduates rank highest in the country for pay. */
function bestMajors(c: College, colleges: College[], programs: Program[], living: Living | null) {
  const me = colleges.indexOf(c), out: { major: number; pay: number; rank: number; of: number; stay: number | null }[] = [];
  programs.forEach((p, major) => {
    const k = p.at.indexOf(me);
    if (k < 0 || !p.pay[k]) return;
    const all = p.at.map((i, j) => payFor(colleges[i], new Map([[colleges[i].id, { pay: p.pay[j], stay: p.stay[j] }]]), living));
    const mine = all[k], known = all.flatMap((x) => (x.kind === "price" ? x.value : []));
    if (mine.kind !== "price" || known.length < 20) return;
    const rank = known.filter((v) => v > mine.value).length + 1;
    if (rank <= known.length / 2) out.push({ major, pay: mine.value, rank, of: known.length, stay: p.stay[k] });
  });
  return out.sort((a, b) => a.rank / a.of - b.rank / b.of).slice(0, 6);
}

type Ask = (c: College) => Price;
function Detail({ c, home, band, cost, pay, living, major, colleges, programs, pickMajor, saved, save, back }: {
  c: College; home: College; band: number; cost: Ask; pay: Ask; living: Living | null; major: Program | null; colleges: College[]; programs: Program[];
  pickMajor: (m: number) => void; saved: boolean; save: () => void; back: () => void;
}) {
  const now = cost(c), mine = cost(home), earns = pay(c), homeEarns = pay(home), isHome = c.id === home.id;
  const past = now.kind === "price" ? c.past[band] : [], known = past.filter((v): v is number => v !== null);
  const best = useMemo(() => bestMajors(c, colleges, programs, living), [c, colleges, programs, living]);
  const gap = (a: Price, b: Price, good: "less" | "more") => {
    if (isHome || a.kind === "unknown" || b.kind === "unknown" || a.value === b.value) return null;
    const word = a.value < b.value ? "less" : "more";
    return <span className={word === good ? "good" : "muted"}>{money(Math.abs(a.value - b.value))} {word} than {shortName(home.name)}</span>;
  };
  return (
    <article className="detail">
      <button className="back" onClick={back}><ArrowLeft size={18} aria-hidden />All colleges</button>
      <h1 tabIndex={-1}>{c.name}</h1>
      <p className="muted">{c.city}, {c.state} · {c.public ? "public" : "private"} · {c.size.toLocaleString()} undergraduates · admits {percent(c.admit)}</p>
      <div className="pair">
        <div><h2>Cost a year</h2><b><Amount p={now} /></b><span className="muted">{c.public && c.state !== home.state ? "Out-of-state list price" : "List price"} <s>{money(listPrice(c, home.state))}</s></span>{now.kind === "price" && now.year && <span className="muted">This is the {now.year} price. The newer one is blank in the federal file.</span>}{gap(now, mine, "less")}{now.kind === "unknown" && <span className="muted">{now.why}</span>}</div>
        <div><h2>Pay after 5 years</h2><b><Amount p={earns} /></b><span className="muted">{major ? majorName(major) : "All graduates"}{living && ", adjusted for living costs"}</span>{gap(earns, homeEarns, "more")}{earns.kind === "unknown" && <span className="muted">{earns.why}</span>}</div>
      </div>
      <div className="do">
        {(c.calc || c.site) && <a className="primary" href={c.calc ?? c.site!} target="_blank" rel="noreferrer">Get your own price from the college<ExternalLink size={16} aria-hidden /></a>}
        <button className="secondary" onClick={save} aria-pressed={saved}><Bookmark size={16} fill={saved ? "currentColor" : "none"} aria-hidden />{saved ? "Saved" : "Save"}</button>
      </div>
      {best.length > 0 && <>
        <h2>Where its graduates out-earn the country</h2>
        <ul className="best">{best.map((b) => (
          <li key={b.major}><button onClick={() => pickMajor(b.major)} title="Compare this major across colleges">
            <span><strong>{majorName(programs[b.major])}</strong><span className="muted">{ordinal(b.rank)} of {b.of.toLocaleString()} colleges{b.stay !== null && ` · ${b.stay}% work in ${c.state}`}</span></span><b>{money(b.pay)}</b>
          </button></li>
        ))}</ul>
      </>}
      <h2>Cost by family income</h2>
      <table>
        <thead><tr><th scope="col">Income</th><th scope="col">{shortName(c.name)}</th>{!isHome && <th scope="col">{shortName(home.name)}</th>}</tr></thead>
        <tbody>{BANDS.map((b, i) => {
          const a = priceFor(c, i, home.state), h = priceFor(home, i, home.state);
          const win = a.kind === "price" && h.kind === "price" && a.value < h.value;
          return <tr key={i} className={i === band ? "you" : ""}><th scope="row">{b.short}</th><td className={win ? "good" : ""}>{a.kind === "price" ? money(a.value) : "Can't tell"}</td>{!isHome && <td>{h.kind === "price" ? money(h.value) : "Can't tell"}</td>}</tr>;
        })}</tbody>
      </table>
      <dl>
        {c.debt !== null && <div><dt>Typical federal loans at graduation</dt><dd>{money(c.debt)}</dd></div>}
        <div className={c.grad !== null && c.grad < LOW_GRAD ? "low" : ""}><dt>Graduate within six years</dt><dd>{percent(c.grad)}</dd></div>
        {now.kind === "price" && !now.year && <div><dt>Students behind this price</dt><dd>{c.n[band]}</dd></div>}
        {known.length > 1 && <div><dt>Price range since {PRICE_YEARS[past.findIndex((v) => v !== null)]}</dt><dd>{money(Math.max(0, Math.min(...known)))} to {money(Math.max(0, ...known))}</dd></div>}
      </dl>
    </article>
  );
}

function PrintSheet({ list, home, band, cost, pay, adjusted, major }: { list: College[]; home: College; band: number; cost: Ask; pay: Ask; adjusted: boolean; major: Program | null }) {
  const text = (p: Price) => (p.kind === "price" ? money(p.value) : "Can't tell");
  const yearOf = (p: Price) => (p.kind === "price" && p.year ? <small> ({p.year})</small> : null);
  return (
    <section className="sheet">
      <h1>My college list</h1>
      <p>Family income {BANDS[band].long}. Cost is the average after grants for students with federal aid, 2024-25. Pay is the median five years after graduating{major ? `, ${majorName(major)}` : ""}{adjusted ? ", adjusted for living costs" : ""}.</p>
      <table>
        <thead><tr><th>College</th><th>List price</th><th>Cost a year</th><th>Pay after 5 years</th><th>Admits</th><th>Get your own price</th></tr></thead>
        <tbody>{[home, ...list.filter((c) => c.id !== home.id)].map((c) => <tr key={c.id}><td>{c.name}<br /><small>{c.city}, {c.state}</small></td><td>{money(listPrice(c, home.state))}</td><td><b>{text(cost(c))}</b>{yearOf(cost(c))}</td><td><b>{text(pay(c))}</b></td><td>{percent(c.admit)}</td><td><small>{c.calc ?? c.site}</small></td></tr>)}</tbody>
      </table>
      <p><b>Next:</b> open each calculator with a parent and last year's tax return. It gives a price for your family, not an average.</p>
      <p><small>Source: College Scorecard, US Department of Education. under-sticker.vercel.app</small></p>
    </section>
  );
}

const Waiting = () => <div aria-busy="true" aria-label="Loading"><span className="wait" style={{ width: 340, height: 42 }} /><span className="wait" style={{ width: 400, height: 26, marginTop: 20 }} />{[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} className="wait" style={{ height: 58, marginTop: 12 }} />)}</div>;
