import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Cam kart üzerindeki metin, zemindeki renk bulutları en güçlü hâlindeyken de okunmalı.
const css = readFileSync(new URL("./aurora.css", import.meta.url), "utf8");
const genel = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

type Renk = [number, number, number, number];
function renk(s: string): Renk {
  if (s.startsWith("#")) return [...[1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), 1] as Renk;
  const p = s.match(/[\d.]+/g)!.map(Number);
  return [p[0], p[1], p[2], p[3] ?? 1];
}
const ustune = (u: Renk, a: Renk): Renk => [...[0, 1, 2].map((i) => u[i] * u[3] + a[i] * (1 - u[3])), 1] as Renk;
function parlaklik(c: Renk) {
  const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const oran = (a: Renk, b: Renk) => {
  const [x, y] = [parlaklik(a), parlaklik(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const blok = (isaret: string) => css.split(`/* ${isaret} */`)[1].split("}")[0];
const deger = (b: string, ad: string) => b.match(new RegExp(`--au-${ad}:\\s*([^;]+);`))![1].trim();

const temalar = ["mor", "okyanus", "gunbatimi", "orman"].map((ad) => {
  const b = genel.split(`html[data-theme="${ad}"] {`)[1].split("}")[0];
  const al = (v: string) => renk(b.match(new RegExp(`--${v}:\\s*(#[0-9a-f]{6})`))![1]);
  return { ad, bulutlar: [al("blob1"), al("blob2"), al("blob3")], g2: al("g2"), g3: al("g3") };
});

for (const mod of ["acik", "koyu"]) {
  test(`cam üstünde metin kontrastı en az 4.5 (${mod})`, () => {
    const b = blok(mod);
    const guc = parseFloat(deger(b, "bulut")) / 100;
    const taban = renk(deger(b, "taban"));
    const katman = (z: Renk, c: Renk) => ustune([c[0], c[1], c[2], guc], z);
    for (const tema of temalar) {
      // Zemin: yalnız taban, tek tek bulutlar ve üst üste binen bulutlar
      const zeminler = [taban, ...tema.bulutlar.map((c) => katman(taban, c)), tema.bulutlar.reduce(katman, taban)];
      for (const zemin of zeminler)
        for (const cam of ["cam", "cam-duz", "cam-soluk"]) {
          const kart = ustune(renk(deger(b, cam)), zemin);
          const cip = ustune(renk(deger(b, "cip")), kart);
          for (const yazi of ["yazi", "soluk", "simdi"])
            for (const yuzey of [kart, cip]) {
              const k = oran(renk(deger(b, yazi)), yuzey);
              assert.ok(k >= 4.5, `${tema.ad} ${cam} ${yazi}: ${k.toFixed(2)}`);
            }
        }
    }
  });
}

test("degrade düğmede beyaz yazı kontrastı en az 4.5", () => {
  const oranlar = [...css.matchAll(/--au-dugme-\d:\s*color-mix\(in srgb, var\(--(g\d)[^)]*\) (\d+)%, #000000\)/g)];
  assert.equal(oranlar.length, 2);
  for (const tema of temalar)
    for (const [, g, yuzde] of oranlar) {
      const c = tema[g as "g2" | "g3"];
      const koyu = ustune([c[0], c[1], c[2], Number(yuzde) / 100], [0, 0, 0, 1]);
      assert.ok(oran([255, 255, 255, 1], koyu) >= 4.5, `${tema.ad} ${g}`);
    }
});
