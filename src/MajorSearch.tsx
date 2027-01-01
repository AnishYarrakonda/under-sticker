import { useEffect, useState } from "react";
import { majorName, type Program } from "./data";
import { loadReader, TOO_WEAK, TRADE, type Match } from "./majors";

const EXAMPLES = ["I want to be a nurse", "I want to make video games", "something with sharks"];

export default function MajorSearch({ programs, chosen, choose, done }: { programs: Program[]; chosen: number | null; choose: (m: number | null) => void; done: () => void }) {
  const [text, setText] = useState("");
  const [share, setShare] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "reading" | "failed">("loading");
  const [trade, setTrade] = useState(false);
  const [found, setFound] = useState<Match[] | null>(null);

  const load = () => { setState("loading"); loadReader(programs, setShare).then(() => setState("ready"), () => setState("failed")); };
  useEffect(load, []);

  async function read(words: string) {
    if (!words.trim()) return;
    setText(words); setState("reading");
    try {
      const matches = await (await loadReader(programs, setShare)).read(words);
      const isTrade = matches[0].program === TRADE && matches[0].score >= TOO_WEAK;
      const good = isTrade ? [] : matches.filter((m) => m.score >= TOO_WEAK && m.program !== TRADE);
      setTrade(isTrade);
      setFound(good);
      choose(good.length ? good[0].program : null);
      setState("ready");
    } catch { setState("failed"); }
  }

  return (
    <form className="picker" onSubmit={(e) => { e.preventDefault(); read(text); }}>
      <label htmlFor="major-q">Say it in your own words</label>
      <div className="row"><input id="major-q" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="I want to make video games" autoComplete="off" maxLength={200} /><button className="primary" disabled={!text.trim() || state === "reading"}>Find</button></div>
      {state === "failed" ? <p>The reader didn't load. <button type="button" className="link" onClick={load}>Try again</button></p>
        : state === "loading" ? <p className="muted">Getting the reader ready, {Math.round(share * 23)} of 23 MB. It runs on your device.</p>
        : !found && <p className="muted">Try {EXAMPLES.map((x, i) => <span key={x}>{i > 0 && ", "}<button type="button" className="link" onClick={() => read(x)}>{x}</button></span>)}</p>}
      {found && (found.length ? <>
        <p className="muted">Closest degree programs. Pick another if the first isn't right.</p>
        <ul className="ticks">{found.map((m) => <li key={m.program}><label><input type="radio" name="major" checked={chosen === m.program} onChange={() => choose(m.program)} />{majorName(programs[m.program])}<span className="muted">{programs[m.program].at.length} colleges</span></label></li>)}</ul>
        <button type="button" className="secondary" onClick={done}>Show colleges</button>
      </> : trade ? <p>That job usually doesn't need a bachelor's degree. Look at community colleges and apprenticeships, which this app doesn't cover.</p> : <p>Can't tell what you mean by that. Try naming a job or a subject in English.</p>)}
    </form>
  );
}
