import test from "node:test";
import assert from "node:assert/strict";
import { STATES, canonicalRegion, municipalityKey, sameMarket, appraiserCoverage } from "../worker/shared/geo.ts";
import { selectComparables } from "../worker/shared/commercial-core.ts";
import { searchRequest } from "../worker/shared/market-search.ts";
import { readFile } from "node:fs/promises";

test("los 32 estados se reconocen y el formulario ofrece los mismos", async () => {
  assert.equal(STATES.length, 32);
  const form = await readFile(new URL("../servicios.js", import.meta.url), "utf8");
  for (const s of STATES) { assert.equal(canonicalRegion(s.toUpperCase()), s); assert.ok(form.includes(`'${s}'`), s); }
});
test("nombres distintos del mismo lugar coinciden y lugares distintos no", () => {
  for (const v of ["CDMX", "D.F.", "Distrito Federal", "ciudad de mexico"]) assert.equal(canonicalRegion(v), "Ciudad de México");
  for (const v of ["México", "Edo. Méx.", "Edomex", "Estado de México"]) assert.equal(canonicalRegion(v), "Estado de México");
  assert.equal(canonicalRegion("Veracruz de Ignacio de la Llave"), "Veracruz");
  const m = (municipality, region) => ({ municipality, region });
  assert.ok(sameMarket(m("Cancún", "Q. Roo"), m("Benito Juárez", "Quintana Roo")));
  assert.ok(sameMarket(m("Alcaldía Benito Juárez", "CDMX"), m("Benito Juárez", "Ciudad de México")));
  assert.ok(!sameMarket(m("Benito Juárez", "CDMX"), m("Benito Juárez", "Quintana Roo")));
  assert.ok(!sameMarket(m("Monterrey", "Nuevo León"), m("Guadalupe", "Nuevo León")));
  assert.ok(!sameMarket(m("Toluca", "Estado de México"), m("Toluca", "CDMX")));
  assert.ok(!sameMarket(m("", ""), m("", "")));
  assert.equal(municipalityKey("Boca del Río", "Veracruz"), "boca del rio"); // la base ya guardada sigue valiendo
});
test("en varios estados se aceptan comparables aunque el portal nombre distinto el lugar", () => {
  for (const [sub, ad] of [[["Ciudad de México", "Coyoacán"], ["CDMX", "Coyoacán"]], [["Estado de México", "Naucalpan"], ["México", "Naucalpan de Juárez"]],
    [["Quintana Roo", "Cancún"], ["Q. Roo", "Benito Juárez"]], [["Nuevo León", "Monterrey"], ["NL", "Monterrey"]], [["Jalisco", "Zapopan"], ["Jal.", "Zapopan"]]]) {
    const subject = { region: sub[0], municipality: sub[1], locality: "Centro", property_type: "casa", area_basis: "built", area: 100, built_area_m2: 100, currency: "MXN" };
    const ads = [1, 2, 3].map(i => ({ region: ad[0], municipality: ad[1], locality: "Centro", property_type: "casa", price: 2000000 + i * 90000, built_area_m2: 95 + i * 3, currency: "MXN",
      operation_type: "offer", price_basis: "total", origin: "web", url: "https://example.com/" + i, price_evidence: "x", area_evidence: "x" }));
    const run = list => selectComparables(subject, list, list.map(a => a.url), "2026-12-29");
    assert.equal(run(ads).included.length, 3, sub.join());
    assert.equal(run(ads.map(a => ({ ...a, region: "Veracruz" }))).included.length, 0);
    assert.match(searchRequest("sale", subject, "quick").input, /alcaldía/);
  }
});
test("el perito se elige por zona", () => {
  const mty = { region: "Nuevo León", municipality: "Monterrey" };
  assert.equal(appraiserCoverage(["Veracruz", "Boca del Río"], mty), -1);
  assert.equal(appraiserCoverage(["Nuevo León"], mty), 2);
  assert.equal(appraiserCoverage(["Monterrey"], mty), 3);
  assert.equal(appraiserCoverage(["Nacional"], mty), 1);
  assert.equal(appraiserCoverage([], mty), 0);
});
