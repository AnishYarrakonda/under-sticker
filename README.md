# Under Sticker

**See which colleges would cost your family less than your state school, and which ones pay off more.**

[Open the app](https://under-sticker.vercel.app)

![Under Sticker comparing nursing programs with San José State](docs/nursing.png)

The list price of a college is rarely what a family pays, and the famous name isn't always the one that pays off. For a family earning $48,001 to $75,000, 24 of the 50 colleges with the highest list prices cost less than San José State. And San José State's nursing graduates earn $157,894 five years out, second of 787 programs and $57,745 more than Penn's. Part of that gap is location: 96% of them work in California, where nurses are paid more and prices run 12% above average.

## Try it in 30 seconds

1. Pick your family's income. Every price on the map changes.
2. Press **Earns more**, then open **What do you want to study?** and type "I want to be a nurse".
3. Tick **Adjust pay for living costs**. San José State drops from 2nd to 3rd of 760.
4. Press **Both** to see what beats your state school on price and pay.

## What it does

- Compares 1,552 four-year colleges with a public college you pick.
- Shows the average yearly price after grants at your income, and median pay five years after graduating, overall or for one major.
- Opens any college to show the majors where its graduates rank highest in the country, its price at all five income levels, and typical loans.
- Finds your major from your own words, and says so when a job usually doesn't need a bachelor's degree.
- Lists colleges that admit at least half of applicants first, and flags any where under 40% graduate.
- Keeps your view in the address, so you can send a result to a parent or counselor.
- Prints a one-page list with a link to each college's own price calculator.
- Says "Can't tell" when the data can't support an answer.

## How it works

```
College Scorecard files ──┐
BEA price levels ─────────┼─ scripts/build_data.py ──> public/data/*.json ──┐
everyday phrases ─────────┴─ scripts/build_majors.py ─> phrase vectors ─────┼─> React app and MapLibre map
what you type ──> MiniLM text model, in your browser ──> closest programs ──┘
```

**The AI reads, code decides.** A small text model (MiniLM, 23 MB) runs in your browser and matches what you type to a federal program name. It never touches a price or a salary. Those come straight from the government files, and the comparison is plain code in [`src/data.ts`](src/data.ts).

**How well the matching works.** I scored it once on 30 new phrases. The first guess was right for 25, and the right program was in the first three for 27. It missed "work at the UN" and "why are some countries poor" completely. After that test I raised the bar for answering, so the second one and "undecided" now get "Can't tell". An earlier set of 40 phrases scored higher (38), but I used that set while building. Both sets are in [`scripts/`](scripts), and both were written for this project, so real use will be messier.

**Living costs.** The data says what share of graduates work in the college's state, but not where the rest went. So the share who stayed is scaled by that state's price level, and the rest count at the US average.

There is no server and no account. What you type stays in your browser.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 12 checks on the data and the comparison
npm run build
```

To rebuild the data, download [College Scorecard (all data)](https://collegescorecard.ed.gov/data/) and [BEA's SARPP file](https://apps.bea.gov/regional/zip/SARPP.zip), then:

```bash
pip install pandas onnxruntime tokenizers
python scripts/build_data.py College_Scorecard_Raw_Data.zip SARPP.zip public/data
```

`scripts/build_majors.py` also needs a model folder holding `tokenizer.json` and `onnx/model_quantized.onnx`, which is `public/model/minilm.onnx`.

## Data and limits

| What | Source | Notes |
|---|---|---|
| Price by income | College Scorecard, 2024-25 | First-year students who got federal aid. Left out when fewer than 10 students were counted. |
| Pay | College Scorecard, graduates of 2017 and 2018, measured in 2022 and 2023, in 2024 dollars | Graduates who got federal aid and were working. Hidden by the government for small programs. |
| Living costs | Bureau of Economic Analysis, 2022 and 2023 | State level, so it understates expensive cities. |

- These are averages, not promises. Use each college's own calculator before deciding.
- For 22 college and income pairs, the 2024-25 price is blank even though 10 or more students were counted. They include MIT, Stanford and seven CUNY colleges, mostly for the lowest incomes. Earlier files had negative prices there, meaning grants covered more than the full cost, and this one has none. The app shows the 2023-24 price instead and labels it.
- Public college prices cover in-state students only, so public colleges in other states show "Can't tell".
- 15 colleges that closed, are closing or merged are left out by hand, as of January 1, 2027. The list and its source are in [`scripts/closed.json`](scripts/closed.json). A closure announced later could still appear.
- Some branch campuses report pay together with their main campus, so they can share one figure.
- Higher pay after one college doesn't prove the college caused it. Who enrolls and where they work matter too.

## AI tools used

Claude was used to research the idea, write the code and test the app. The app itself runs the open MiniLM model for the major search.

## Credits

- Data: [College Scorecard](https://collegescorecard.ed.gov), US Department of Education, and the [Bureau of Economic Analysis](https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area). Both are public domain.
- Map: [OpenFreeMap](https://openfreemap.org), [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright).
- Model: [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), Apache 2.0.
- Code: MapLibre GL JS, React, ONNX Runtime Web, Lucide icons and the Schibsted Grotesk typeface.
- The list and map layout follows patterns common to travel search sites.

Built by Anish Yarrakonda. [MIT license](LICENSE).
