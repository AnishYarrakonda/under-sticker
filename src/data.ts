export type College = {
  id: number; name: string; city: string; state: string; lat: number; lon: number;
  public: boolean; size: number; admit: number | null; grad: number | null;
  /** Median pay of all graduates five years out. */
  pay: number | null; debt: number | null;
  /** Percent of graduates who work in the college's state. */
  stay: number | null;
  /** Published yearly cost. For a public college this is for students from its state, and `away` is for everyone else. */
  sticker: number; away: number | null; site: string | null; calc: string | null;
  /** Average yearly price after grants for each income band, or null. */
  net: (number | null)[];
  /** Students behind each price. */
  n: (number | null)[];
  /** Price for each band over the last five years, oldest first. */
  past: (number | null)[][];
};
/** `at` holds college positions. `pay` and `stay` line up with it: median pay five years out, percent working in state. */
export type Program = { cip: string; name: string; at: number[]; pay: (number | null)[]; stay: (number | null)[] };
export type Mode = "cost" | "pay" | "both";

export const BANDS = [
  { short: "Under $30k", long: "$30,000 or less" },
  { short: "$30k to $48k", long: "$30,001 to $48,000" },
  { short: "$48k to $75k", long: "$48,001 to $75,000" },
  { short: "$75k to $110k", long: "$75,001 to $110,000" },
  { short: "Over $110k", long: "more than $110,000" },
];
export const PRICE_YEARS = ["2020-21", "2021-22", "2022-23", "2023-24", "2024-25"];
export const SAN_JOSE_STATE = 122755;

export type Price =
  /** `year` is set when the price is older than the rest. */
  | { kind: "price"; value: number; year?: string }
  | { kind: "unknown"; why: string };

export const listPrice = (c: College, homeState: string) => (c.public && c.state !== homeState ? c.away ?? c.sticker : c.sticker);

/** What a student living in `homeState` can be told about this college's price. */
export function priceFor(c: College, band: number, homeState: string): Price {
  if (c.public && c.state !== homeState)
    return { kind: "unknown", why: "The federal price for public colleges only covers students who live in that state. From out of state it is usually much higher." };
  const value = c.net[band];
  if (value === null) {
    // The 2024-25 file has no negative prices, where earlier years had dozens, and leaves some big groups blank.
    // So the year before is shown instead, and labeled. Below $0 means grants covered more than the whole cost.
    const before = c.past[band][3];
    if ((c.n[band] ?? 0) >= 10 && before !== null) return { kind: "price", value: Math.max(0, before), year: PRICE_YEARS[3] };
    return { kind: "unknown", why: "Fewer than 10 students at this income were counted, or the college reported no price." };
  }
  return { kind: "price", value };
}

const NO_PAY = "The Department of Education hides pay when too few graduates were counted.";
export type MajorRow = { pay: number | null; stay: number | null };
/** Price level of each state, where 100 is the US average. */
export type Living = Record<string, number>;

/**
 * Pay five years after a bachelor's degree, for one major or for everyone.
 * With `living`, the share who stayed in the college's state is scaled by that state's
 * prices. Where the others live isn't published, so they count at the US average.
 */
export function payFor(c: College, major: Map<number, MajorRow> | null, living: Living | null): Price {
  const row: MajorRow | undefined = major ? major.get(c.id) : c;
  if (!row?.pay) return { kind: "unknown", why: NO_PAY };
  if (!living) return { kind: "price", value: row.pay };
  const stay = row.stay ?? c.stay, prices = living[c.state];
  if (stay == null || !prices) return { kind: "unknown", why: "There is no federal figure for where these graduates work or what living there costs." };
  return { kind: "price", value: row.pay / ((stay / 100) * (prices / 100) + (1 - stay / 100)) };
}

export type Standing = "under" | "over" | "unknown";
/** How a college does against the home college. "under" means it wins on what `mode` asks for. */
export function compare(mode: Mode, cost: Price, pay: Price, homeCost: Price, homePay: Price): Standing {
  const costs = cost.kind === "price" && homeCost.kind === "price" ? cost.value < homeCost.value : null;
  const pays = pay.kind === "price" && homePay.kind === "price" ? pay.value > homePay.value : null;
  if (mode !== "both") { const w = mode === "cost" ? costs : pays; return w === null ? "unknown" : w ? "under" : "over"; }
  if (costs === false || pays === false) return "over";
  return costs === null || pays === null ? "unknown" : "under";
}

/** Shorter program names for headings and chips. */
export const majorName = (p: Program) => {
  if (NAMES[p.cip]) return NAMES[p.cip];
  const name = inText(p.name.split(/,|\/| and Related/)[0]);
  return name[0].toUpperCase() + name.slice(1);
};
/** Lower case for the middle of a sentence, except names and initials. */
export const inText = (name: string) => name.split(" ").map((w) => (/^[A-Z]{2}|^(Spanish|French|Italian|German|English|Asian|Slavic|East|Middle|Eastern|Bible|Classics)/.test(w) ? w : w.toLowerCase())).join(" ");
const NAMES: Record<string, string> = {
  "5138": "Nursing", "3101": "Recreation", "5131": "Nutrition and dietetics", "0901": "Communication", "5100": "Health sciences", "1107": "Computer science", "1419": "Mechanical engineering", "1408": "Civil engineering", "1312": "Elementary teaching", "1313": "Subject teaching", "5202": "Business management", "5203": "Accounting", "5208": "Finance",
  "3105": "Kinesiology", "0301": "Environmental science", "1410": "Electrical engineering", "1402": "Aerospace engineering", "5004": "Design",
  "1609": "Spanish, French and Italian", "2200": "Legal studies", "5005": "Theatre", "5006": "Film and photography", "5007": "Art", "1501": "Architectural technology",
  "1405": "Biomedical engineering", "5109": "Health diagnostics and treatment", "5107": "Health administration", "5212": "Information systems", "2613": "Ecology and evolution",
  "0909": "Advertising and public relations", "4006": "Geology", "4510": "Political science", "2602": "Biochemistry", "1110": "IT and cybersecurity", "4301": "Criminal justice",
  "0100": "Agriculture", "0113": "Pre-veterinary", "0183": "Veterinary technology", "0302": "Natural resources policy", "0403": "City planning",
  "0408": "Architectural history", "0502": "Ethnic and gender studies", "0907": "Digital media and broadcasting", "0999": "Communication, other",
  "1002": "Audio and video production", "1104": "Information science", "1302": "Bilingual education", "1305": "Instructional design", "1399": "Education, other",
  "1414": "Environmental engineering", "1432": "Polymer engineering", "1439": "Geological engineering", "1442": "Robotics engineering", "1445": "Biological engineering",
  "1499": "Engineering, other", "1500": "Engineering technology", "1502": "Civil engineering technology", "1503": "Electrical engineering technology",
  "1504": "Electromechanical technology", "1505": "Environmental technology", "1506": "Industrial technology", "1508": "Mechanical engineering technology",
  "1512": "Computer engineering technology", "1513": "Drafting", "1599": "Engineering technology, other", "1101": "Computing, general", "1199": "Computing, other",
  "1301": "Education, general", "1601": "Linguistics", "1603": "East Asian languages", "1604": "Slavic languages", "1605": "German", "1611": "Middle Eastern languages",
  "1612": "Classics", "1907": "Child and family studies", "1905": "Food and nutrition", "2301": "English", "2313": "Writing", "2399": "English, other",
  "2401": "Liberal arts", "2604": "Cell biology", "2609": "Physiology", "2611": "Bioinformatics", "2799": "Math and statistics, other", "2902": "Intelligence studies",
  "3000": "Interdisciplinary studies", "3014": "Museum studies", "3015": "Science and society", "3020": "International studies", "3023": "Multicultural studies",
  "3026": "Cultural studies", "3051": "Philosophy, politics and economics", "3099": "Interdisciplinary, other", "3103": "Parks and recreation",
  "3802": "Religious studies", "3902": "Bible studies", "3903": "Missionary studies", "4201": "Psychology", "4228": "Clinical and counseling psychology",
  "4299": "Psychology, other", "4400": "Human services", "4501": "Social sciences", "4599": "Social sciences, other", "5001": "Visual and performing arts",
  "5010": "Arts management", "5110": "Medical lab science", "5111": "Pre-med and pre-health", "5132": "Health education and ethics", "5199": "Health professions, other",
  "5201": "Business, general", "5205": "Business communication", "5206": "Business economics", "5209": "Hospitality", "5218": "Retail and sales",
  "5219": "Specialized sales", "5299": "Business, other",
};
export const ordinal = (n: number) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th");

export const money = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US");
export const percent = (n: number | null) => (n === null ? "not reported" : Math.round(n * 100) + "%");

export async function getJson<T>(url: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url} returned ${r.status}`);
      return await r.json();
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise((ok) => setTimeout(ok, 600 * (attempt + 1)));
    }
  }
}
