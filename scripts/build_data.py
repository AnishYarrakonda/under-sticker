"""Build public/data/*.json from the College Scorecard download.

Usage: python scripts/build_data.py College_Scorecard_Raw_Data.zip SARPP.zip out_dir
Prices are average net price by family income, 2024-25 (MERGED2025_26, see the
Institution_Cohort_Map tab of the Scorecard data dictionary).
"""
import json, os, sys, zipfile
import pandas as pd

ZIP, LIVING, OUT = sys.argv[1:4]
YEARS = [2021, 2022, 2023, 2024, 2025]  # file years; each price is for the year before
BANDS = range(1, 6)
MIN_STUDENTS, MIN_SIZE = 10, 300
PRICE = [f"NPT4{b}_{s}" for b in BANDS for s in ("PUB", "PRIV")]
COUNT = [f"NUM4{b}_{s}" for b in BANDS for s in ("PUB", "PRIV")]
STATIC = ["INSTNM", "CITY", "STABBR", "LATITUDE", "LONGITUDE", "CONTROL", "PREDDEG", "CURROPER",
          "UGDS", "ADM_RATE", "C150_4", "COSTT4_A", "TUITIONFEE_IN", "TUITIONFEE_OUT", "INSTURL", "NPCURL", "MD_EARN_WNE_5YR", "GRAD_DEBT_MDN"]
TEXT = {"INSTNM", "CITY", "STABBR", "INSTURL", "NPCURL"}


def read(name, cols):
    with zipfile.ZipFile(ZIP).open(name) as f:
        d = pd.read_csv(f, usecols=["UNITID"] + cols, low_memory=False,
                        na_values=["NULL", "PrivacySuppressed", "PS"])
    for c in cols:
        if c not in TEXT and c != "CIPDESC":
            d[c] = pd.to_numeric(d[c], errors="coerce")
    return d


def by_band(d, stem):
    return {b: d[f"{stem}4{b}_PUB"].fillna(d[f"{stem}4{b}_PRIV"]) for b in BANDS}


now = read("Most-Recent-Cohorts-Institution.csv", STATIC).set_index("UNITID")
hist = {y: read(f"MERGED{y}_{(y + 1) % 100:02d}_PP.csv", PRICE + COUNT).set_index("UNITID") for y in YEARS}
price = {y: by_band(hist[y], "NPT") for y in YEARS}
count = {y: by_band(hist[y], "NUM") for y in YEARS}

# The download still lists some colleges that closed, are closing or merged into another one.
CLOSED = {int(u) for u in json.load(open(os.path.join(os.path.dirname(__file__), "closed.json")))["colleges"]}

last = YEARS[-1]
has_price = pd.concat([price[last][b] for b in BANDS], axis=1).notna().any(axis=1)
keep = now[(now.PREDDEG == 3) & (now.CURROPER == 1) & (now.UGDS >= MIN_SIZE) & now.COSTT4_A.notna()
           & now.LATITUDE.notna() & now.index.isin(has_price[has_price].index)
           & ~now.index.isin(CLOSED)].sort_values("INSTNM")

num = lambda v, r=0: None if pd.isna(v) else (round(float(v), r) if r else int(round(v)))
link = lambda u: None if pd.isna(u) else ("https://" + str(u).split("://")[-1].strip().replace(" ", "%20"))


def cell(y, b, u):
    """A price, or None when missing or resting on fewer than MIN_STUDENTS students."""
    p, n = price[y][b].get(u), count[y][b].get(u)
    return None if p is None or pd.isna(p) or pd.isna(n) or n < MIN_STUDENTS else int(round(p))


colleges = []
for u, r in keep.iterrows():
    colleges.append(dict(
        id=int(u), name=r.INSTNM.replace("San Jose State", "San José State").replace("-Main Campus", ""), city=r.CITY, state=r.STABBR, lat=round(r.LATITUDE, 4), lon=round(r.LONGITUDE, 4),
        public=bool(r.CONTROL == 1), size=num(r.UGDS), admit=num(r.ADM_RATE, 3), grad=num(r.C150_4, 3),
        sticker=num(r.COSTT4_A), away=num(r.COSTT4_A + r.TUITIONFEE_OUT - r.TUITIONFEE_IN) if r.CONTROL == 1 else None, site=link(r.INSTURL), calc=link(r.NPCURL),
        pay=num(r.MD_EARN_WNE_5YR), debt=num(r.GRAD_DEBT_MDN),
        net=[cell(last, b, u) for b in BANDS], n=[num(count[last][b].get(u)) for b in BANDS],
        past=[[cell(y, b, u) for y in YEARS] for b in BANDS]))

PAY = ["EARN_MDN_5YR", "EARN_COUNT_WNE_5YR", "EARN_IN_STATE_5YR"]
fos = read("Most-Recent-Cohorts-Field-of-Study.csv", ["CIPCODE", "CIPDESC", "CREDLEV", "IPEDSCOUNT1", "IPEDSCOUNT2"] + PAY)
index = {c["id"]: i for i, c in enumerate(colleges)}
fos = fos[(fos.CREDLEV == 3) & fos.UNITID.isin(index)
          & ((fos[["IPEDSCOUNT1", "IPEDSCOUNT2"]].sum(axis=1) > 0) | fos.EARN_MDN_5YR.notna())]
fos = fos.assign(at=fos.UNITID.map(index), stay=(100 * fos.EARN_IN_STATE_5YR / fos.EARN_COUNT_WNE_5YR)).sort_values("at")
fos = fos.drop_duplicates(["CIPCODE", "at"])
share = fos.groupby("at")[["EARN_IN_STATE_5YR", "EARN_COUNT_WNE_5YR"]].sum(min_count=1)
for i, r in share.iterrows():
    colleges[i]["stay"] = num(100 * r.EARN_IN_STATE_5YR / r.EARN_COUNT_WNE_5YR) if r.EARN_COUNT_WNE_5YR > 0 else None

# Regional price parity (US = 100), averaged over the two years the pay was measured in.
with zipfile.ZipFile(LIVING) as z:
    rpp = pd.read_csv(z.open(next(n for n in z.namelist() if n.startswith("SARPP_STATE"))), encoding="latin1")
rpp = rpp[rpp.LineCode == 1].set_index("GeoName")[["2022", "2023"]].astype(float).mean(axis=1)
STATES = json.load(open(os.path.join(os.path.dirname(__file__), "states.json")))
living = {code: round(float(rpp[name]), 2) for code, name in STATES.items()}

# For each program: which colleges award it, median pay five years out, percent working in the college's state.
programs = [dict(cip=f"{int(k):04d}", name=g.CIPDESC.iloc[0].rstrip("."), at=[int(i) for i in g["at"]],
                 pay=[num(v) for v in g.EARN_MDN_5YR], stay=[num(v) for v in g.stay])
            for k, g in fos.groupby("CIPCODE")]

dump = lambda o, n: open(f"{OUT}/{n}", "w").write(json.dumps(o, ensure_ascii=False, separators=(",", ":")))
dump(colleges, "colleges.json"); dump(programs, "programs.json"); dump(living, "living.json")
print(len(colleges), "colleges", len(programs), "programs")
