import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, listPrice, ordinal, payFor, priceFor } from "../src/data.ts";
import { readLink, writeLink } from "../src/link.ts";
import { wordpiece } from "../src/wordpiece.ts";

const load = (n) => JSON.parse(readFileSync(new URL(`../public/data/${n}.json`, import.meta.url)));
const colleges = load("colleges"), programs = load("programs"), living = load("living");
const sjsu = colleges.find((c) => c.id === 122755), umich = colleges.find((c) => c.id === 170976), penn = colleges.find((c) => c.id === 215062);
const price = (value) => ({ kind: "price", value }), unknown = { kind: "unknown", why: "" };

test("a public college is only priced for students in its state", () => {
  assert.equal(priceFor(umich, 2, "CA").kind, "unknown");
  assert.equal(priceFor(umich, 2, "MI").kind, "price");
});
test("prices resting on fewer than 10 students are left out", () => {
  for (const c of colleges) c.net.forEach((p, b) => { if (p !== null) assert.ok(c.n[b] >= 10, c.name); });
});
test("both needs a lower cost and higher pay, and says so when it can't tell", () => {
  assert.equal(compare("both", price(1), price(9), price(2), price(8)), "under");
  assert.equal(compare("both", price(1), price(7), price(2), price(8)), "over");
  assert.equal(compare("both", unknown, price(9), price(2), price(8)), "unknown");
  assert.equal(compare("both", unknown, price(7), price(2), price(8)), "over");
});
test("living costs scale only the graduates who stayed in state", () => {
  const c = { id: 1, state: "XX", pay: 100, stay: 50 };
  assert.equal(Math.round(payFor(c, null, { XX: 120 }).value * 100) / 100, 90.91);
  assert.equal(payFor(c, null, {}).kind, "unknown");
});
test("San José State nurses out-earn Penn nurses, before and after living costs", () => {
  const p = programs.find((x) => x.cip === "5138");
  const rows = new Map(p.at.map((i, k) => [colleges[i].id, { pay: p.pay[k], stay: p.stay[k] }]));
  for (const l of [null, living]) assert.ok(payFor(sjsu, rows, l).value > payFor(penn, rows, l).value);
});
test("every program row lines up", () => {
  for (const p of programs) { assert.equal(p.at.length, p.pay.length); assert.equal(p.at.length, p.stay.length); assert.ok(p.at.every((i) => colleges[i])); }
});
test("ordinals", () => assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 111, 112].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "111th", "112th"]));
test("the tokenizer matches the reference", () => {
  const vocab = new Map(readFileSync(new URL("../public/model/vocab.txt", import.meta.url), "utf8").split("\n").map((w, i) => [w.trim(), i]));
  const cases = JSON.parse(readFileSync(new URL("./tokenizer_cases.json", import.meta.url)));
  for (const [text, ids] of cases) assert.deepEqual(wordpiece(text, vocab), ids, text);
});
test("a shared link restores the view, and junk in a link is ignored", () => {
  const view = { mode: "pay", band: 0, homeId: 170976, admit: 0.5, major: "5138", adjust: true, openId: 215062, saved: [122755, 215062] };
  assert.deepEqual(readLink(writeLink(view)), view);
  assert.equal(writeLink(readLink("?income=99&show=x&home=abc&saved=1-2&major=<b>&admit=7")), "/");
});
test("colleges that closed or are closing are left out", () => {
  const closed = JSON.parse(readFileSync(new URL("./closed.json", import.meta.url))).colleges;
  for (const c of colleges) assert.ok(!closed[c.id], c.name);
});
test("a blank price for a big group falls back to the year before, with its year", () => {
  const mit = colleges.find((c) => c.id === 166683), hunter = colleges.find((c) => c.id === 190594);
  assert.deepEqual(priceFor(mit, 0, "CA"), { kind: "price", value: 0, year: "2023-24" });
  assert.deepEqual(priceFor(hunter, 0, "NY"), { kind: "price", value: 1029, year: "2023-24" });
});
test("out-of-state students see the out-of-state list price", () => assert.ok(listPrice(umich, "CA") > listPrice(umich, "MI")));
