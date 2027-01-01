"""Embed program names and everyday phrases, and score the matcher on held-out phrases.

Usage: python scripts/build_majors.py model_dir data_dir [phrases.json]
"""
import json, os, re, sys
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer

M, D = sys.argv[1], sys.argv[2]
here = os.path.dirname(__file__)
tok = Tokenizer.from_file(f"{M}/tokenizer.json")
net = ort.InferenceSession(f"{M}/onnx/model_quantized.onnx")


def embed(t):
    e = tok.encode(t)
    ids = np.array([[i for i, m in zip(e.ids, e.attention_mask) if m]], dtype=np.int64)
    h = net.run(None, {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)})[0][0]
    v = h.mean(0)
    return v / np.linalg.norm(v)


programs = json.load(open(f"{D}/programs.json"))
alias = json.load(open(f"{here}/aliases.json"))
phrases, owner = [], []
for i, p in enumerate(programs):
    for t in [p["name"]] + [a.strip() for a in alias.get(p["cip"], "").split(",") if a.strip()]:
        phrases.append(t); owner.append(i)
# Jobs people usually train for without a bachelor's degree. They belong to no program, so owner is -1.
for t in json.load(open(f"{here}/trades.json")):
    phrases.append(t); owner.append(-1)
V = np.array([embed(t) for t in phrases])
json.dump(dict(owner=owner, dim=V.shape[1]), open(f"{D}/majors.json", "w"), separators=(",", ":"))
np.round(V / np.abs(V).max() * 127).astype(np.int8).tofile(f"{D}/majors.bin")

# Near-ties go to the degree more colleges offer.
COMMON = 0.03
edge = np.array([COMMON * np.log10(len(programs[i]["at"])) if i >= 0 else 0 for i in owner])
own = np.array(owner); hit1 = hit3 = 0
tests = json.load(open(f"{here}/{sys.argv[3] if len(sys.argv) > 3 else 'major_test_phrases.json'}"))
for q, ok in tests:
    s = V @ embed(q) + edge
    best = {}
    for j in np.argsort(-s):
        best.setdefault(programs[own[j]]["cip"] if own[j] >= 0 else "trade", s[j])
        if len(best) == 3: break
    top = list(best)
    hit1 += top[0] in ok; hit3 += any(t in ok for t in top)
    if top[0] not in ok: print("first guess missed:", q, [(t, round(float(best[t]), 2)) for t in top])
print(f"{len(phrases)} phrases. First guess right {hit1}/{len(tests)}, in first three {hit3}/{len(tests)}")
