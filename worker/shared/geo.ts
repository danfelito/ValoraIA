// Normalización de lugares de México. Los nombres de estados y municipios llegan escritos de muchas
// formas ("CDMX", "Ciudad de México", "Distrito Federal"). Aquí se llevan a un solo nombre para que
// un comparable válido no se descarte por cómo se escribió su ubicación.
type Row = Record<string, any>;
const key = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const REGIONS: Record<string, string[]> = { "Aguascalientes": ["ags"], "Baja California": ["bc", "b c", "baja california norte"], "Baja California Sur": ["bcs", "b c s"], "Campeche": ["camp"],
    "Chiapas": ["chis"], "Chihuahua": ["chih"], "Ciudad de México": ["cdmx", "df", "d f", "distrito federal", "mexico df", "mexico d f", "ciudad de mexico cdmx", "mexico city"],
    "Coahuila": ["coah", "coahuila de zaragoza"], "Colima": ["col"], "Durango": ["dgo"], "Estado de México": ["mexico", "edomex", "edo mex", "edo de mexico", "edo de mex", "estado de mex", "mex"],
    "Guanajuato": ["gto"], "Guerrero": ["gro"], "Hidalgo": ["hgo"], "Jalisco": ["jal"], "Michoacán": ["mich", "michoacan de ocampo"], "Morelos": ["mor"], "Nayarit": ["nay"],
    "Nuevo León": ["nl", "n l"], "Oaxaca": ["oax"], "Puebla": ["pue"], "Querétaro": ["qro", "queretaro de arteaga"], "Quintana Roo": ["qroo", "q roo"], "San Luis Potosí": ["slp", "s l p"],
    "Sinaloa": ["sin"], "Sonora": ["son"], "Tabasco": ["tab"], "Tamaulipas": ["tamps"], "Tlaxcala": ["tlax"], "Veracruz": ["ver", "veracruz de ignacio de la llave", "veracruz llave"],
    "Yucatán": ["yuc"], "Zacatecas": ["zac"] };
export const STATES = Object.keys(REGIONS);
const REGION_INDEX = new Map(Object.entries(REGIONS).flatMap(([name, alias]) => [name, ...alias].map(a => [key(a), name] as [string, string])));

// Nombres completos o comunes que los portales usan en lugar del nombre del municipio.
const CITIES: Record<string, string> = { "santiago de queretaro": "queretaro", "queretaro qro": "queretaro", "heroica veracruz": "veracruz", "puerto de veracruz": "veracruz", "veracruz puerto": "veracruz", "heroica puebla de zaragoza": "puebla",
    "puebla de zaragoza": "puebla", "oaxaca": "oaxaca de juarez", "xalapa enriquez": "xalapa", "jalapa": "xalapa", "ciudad juarez": "juarez", "cd juarez": "juarez",
    "san pedro": "san pedro garza garcia", "tuxtla": "tuxtla gutierrez", "naucalpan": "naucalpan de juarez", "tlalnepantla": "tlalnepantla de baz", "acapulco": "acapulco de juarez" };
// Ciudades y destinos cuyo municipio se llama distinto; sólo valen dentro de su estado.
const CITIES_BY_REGION: Record<string, Record<string, string>> = {
  "Quintana Roo": { "cancun": "benito juarez", "playa del carmen": "solidaridad", "chetumal": "othon p blanco" },
  "Baja California Sur": { "cabo san lucas": "los cabos", "san jose del cabo": "los cabos" },
  "Tabasco": { "villahermosa": "centro" }, "Guerrero": { "ixtapa": "zihuatanejo de azueta", "zihuatanejo": "zihuatanejo de azueta" },
  "Veracruz": { "jalapa": "xalapa" },
};

// Nombre oficial del estado; si no se reconoce, se conserva lo escrito.
export function canonicalRegion(value: unknown): string {
  const text = String(value ?? "").trim(), k = key(text);
  return REGION_INDEX.get(k) || REGION_INDEX.get(k.replace(/^estado (de |del )?/, "")) || text;
}
export function municipalityKey(value: unknown, region: unknown = ""): string {
  const text = key(value).replace(/^(municipio|alcaldia|delegacion) (de |del )?/, ""), r = canonicalRegion(region);
  // Tabasco tiene un municipio llamado Jalapa, distinto de Xalapa.
  if (text === "jalapa" && r !== "Veracruz") return text;
  return CITIES_BY_REGION[r]?.[text] || CITIES[text] || text;
}
// Mismo mercado: mismo estado y mismo municipio.
export function sameMarket(a: Row, b: Row): boolean {
  const region = key(canonicalRegion(a.region)), city = municipalityKey(a.municipality, a.region);
  return !!region && !!city && region === key(canonicalRegion(b.region)) && city === municipalityKey(b.municipality, b.region);
}

// Cobertura de un perito: municipio (3), estado (2), todo el país (1), sin zona registrada (0) o fuera de zona (-1).
export function appraiserCoverage(regions: unknown, place: Row): number {
  const list = (Array.isArray(regions) ? regions : []).map(x => String(x).trim()).filter(Boolean);
  if (!list.length) return 0;
  const region = key(canonicalRegion(place.region)), city = municipalityKey(place.municipality, place.region);
  let best = -1;
  for (const item of list) {
    if (city && municipalityKey(item, place.region) === city) best = Math.max(best, 3);
    if (region && key(canonicalRegion(item)) === region) best = Math.max(best, 2);
    if (["nacional", "todo mexico", "republica mexicana"].includes(key(item))) best = Math.max(best, 1);
  }
  return best;
}
