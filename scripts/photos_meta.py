"""Ask Wikimedia Commons for the license and author of each campus photo."""
import csv, json, re, sys, html, urllib.parse, urllib.request, urllib.error, time

UA = {"User-Agent": "college-price-map/1.0 (student project)"}
src, out = sys.argv[1], sys.argv[2]
names = {}
for r in csv.DictReader(open(src)):
    if r["img"] and r["id"].strip().isdigit():
        names.setdefault(int(r["id"]), urllib.parse.unquote(r["img"].rsplit("/", 1)[1]).replace("_", " "))

strip = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()
files, meta = sorted(set(names.values())), {}
for i in range(0, len(files), 50):
    q = urllib.parse.urlencode({
        "action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": 960, "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist|Restrictions",
        "titles": "|".join("File:" + f for f in files[i:i + 50])})
    for attempt in range(12):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request("https://commons.wikimedia.org/w/api.php?" + q, headers=UA), timeout=30))
            break
        except urllib.error.HTTPError as e:
            time.sleep(int(e.headers.get("retry-after") or 5) + 2 * attempt)
    else:
        sys.exit("Commons kept refusing, stopped at file %d" % i)
    for p in d["query"]["pages"].values():
        if "imageinfo" not in p: continue
        x = p["imageinfo"][0]; e = x.get("extmetadata", {})
        g = lambda k: strip(e.get(k, {}).get("value"))
        meta[p["title"][5:]] = dict(thumb=x.get("thumburl"), page=x["descriptionurl"], w=x["width"], h=x["height"],
            mime=x["mime"], license=g("LicenseShortName"), licenseUrl=g("LicenseUrl"), author=g("Artist")[:80])
    time.sleep(2)
json.dump({str(u): dict(file=f, **meta[f]) for u, f in names.items() if f in meta}, open(out, "w"))
