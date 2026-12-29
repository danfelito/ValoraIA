// Configuración por país y normalización de lugares. Los nombres de estados, departamentos y
// municipios llegan escritos de muchas formas ("CDMX", "Ciudad de México", "Distrito Federal").
// Aquí se llevan a un solo nombre para que un comparable válido no se descarte por cómo se escribió.
type Row = Record<string, any>;
export type Country = "MX" | "CO";

export const COUNTRIES: Record<Country, Row> = {
  MX: { name: "México", currency: "MXN", locale: "es-MX", regionLabel: "Estado", rent: "RENTA",
    portals: "Inmuebles24, Lamudi, Propiedades.com, Vivanuncios, Mercado Libre Inmuebles, iCasas, Trovit, Casas y Terrenos",
    // redondeo de valores y rentas, y escala de la moneda para detectar anuncios repetidos
    step: 10000, rentStep: 500, scale: 1, rentYield: 0.10 },
  CO: { name: "Colombia", currency: "COP", locale: "es-CO", regionLabel: "Departamento", rent: "ARRIENDO",
    portals: "Fincaraíz, Metrocuadrado, Ciencuadras, Mercado Libre Inmuebles, Properati, Mitula",
    step: 1000000, rentStep: 10000, scale: 200, rentYield: 0.06 },
};
export const countryOf = (v: unknown): Country => String(v ?? "").trim().toUpperCase() === "CO" ? "CO" : "MX";
export const countryByCurrency = (currency: unknown): Country => currency === "COP" ? "CO" : "MX";

const key = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const REGIONS: Record<Country, Record<string, string[]>> = {
  MX: { "Aguascalientes": ["ags"], "Baja California": ["bc", "b c", "baja california norte"], "Baja California Sur": ["bcs", "b c s"], "Campeche": ["camp"],
    "Chiapas": ["chis"], "Chihuahua": ["chih"], "Ciudad de México": ["cdmx", "df", "d f", "distrito federal", "mexico df", "mexico d f", "ciudad de mexico cdmx", "mexico city"],
    "Coahuila": ["coah", "coahuila de zaragoza"], "Colima": ["col"], "Durango": ["dgo"], "Estado de México": ["mexico", "edomex", "edo mex", "edo de mexico", "edo de mex", "estado de mex", "mex"],
    "Guanajuato": ["gto"], "Guerrero": ["gro"], "Hidalgo": ["hgo"], "Jalisco": ["jal"], "Michoacán": ["mich", "michoacan de ocampo"], "Morelos": ["mor"], "Nayarit": ["nay"],
    "Nuevo León": ["nl", "n l"], "Oaxaca": ["oax"], "Puebla": ["pue"], "Querétaro": ["qro", "queretaro de arteaga"], "Quintana Roo": ["qroo", "q roo"], "San Luis Potosí": ["slp", "s l p"],
    "Sinaloa": ["sin"], "Sonora": ["son"], "Tabasco": ["tab"], "Tamaulipas": ["tamps"], "Tlaxcala": ["tlax"], "Veracruz": ["ver", "veracruz de ignacio de la llave", "veracruz llave"],
    "Yucatán": ["yuc"], "Zacatecas": ["zac"] },
  CO: { "Amazonas": [], "Antioquia": [], "Arauca": [], "Atlántico": [], "Bogotá D.C.": ["bogota", "bogota dc", "distrito capital", "bogota distrito capital", "santafe de bogota", "santa fe de bogota"],
    "Bolívar": [], "Boyacá": [], "Caldas": [], "Caquetá": [], "Casanare": [], "Cauca": [], "Cesar": [], "Chocó": [], "Córdoba": [], "Cundinamarca": [], "Guainía": [], "Guaviare": [],
    "Huila": [], "La Guajira": ["guajira"], "Magdalena": [], "Meta": [], "Nariño": [], "Norte de Santander": ["n de santander"], "Putumayo": [], "Quindío": [], "Risaralda": [],
    "San Andrés y Providencia": ["san andres", "archipielago de san andres providencia y santa catalina"], "Santander": [], "Sucre": [], "Tolima": [], "Valle del Cauca": ["valle"], "Vaupés": [], "Vichada": [] },
};
const REGION_INDEX = Object.fromEntries((Object.keys(REGIONS) as Country[]).map(c => [c, new Map(Object.entries(REGIONS[c]).flatMap(([name, alias]) => [name, ...alias].map(a => [key(a), name] as [string, string])))])) as Record<Country, Map<string, string>>;

// Localidades turísticas o nombres completos que los portales usan en lugar del municipio.
const CITIES: Record<Country, Record<string, string>> = {
  MX: { "santiago de queretaro": "queretaro", "queretaro qro": "queretaro", "heroica veracruz": "veracruz", "puerto de veracruz": "veracruz", "veracruz puerto": "veracruz", "heroica puebla de zaragoza": "puebla",
    "puebla de zaragoza": "puebla", "oaxaca": "oaxaca de juarez", "xalapa enriquez": "xalapa", "jalapa": "xalapa", "ciudad juarez": "juarez", "cd juarez": "juarez",
    "san pedro": "san pedro garza garcia", "tuxtla": "tuxtla gutierrez", "naucalpan": "naucalpan de juarez", "tlalnepantla": "tlalnepantla de baz", "acapulco": "acapulco de juarez" },
  CO: { "bogota d c": "bogota", "bogota dc": "bogota", "santafe de bogota": "bogota", "santa fe de bogota": "bogota", "santiago de cali": "cali", "cartagena de indias": "cartagena",
    "san jose de cucuta": "cucuta", "san juan de pasto": "pasto" },
};
// Estos cambios sólo valen dentro de su estado.
const CITIES_BY_REGION: Record<string, Record<string, string>> = {
  "Quintana Roo": { "cancun": "benito juarez", "playa del carmen": "solidaridad", "chetumal": "othon p blanco" },
  "Baja California Sur": { "cabo san lucas": "los cabos", "san jose del cabo": "los cabos" },
  "Tabasco": { "villahermosa": "centro" }, "Guerrero": { "ixtapa": "zihuatanejo de azueta", "zihuatanejo": "zihuatanejo de azueta" },
  "Veracruz": { "jalapa": "xalapa" },
};

// Nombre oficial del estado o departamento; si no se reconoce, se conserva lo escrito.
export function canonicalRegion(value: unknown, country: Country = "MX"): string {
  const text = String(value ?? "").trim();
  return REGION_INDEX[country].get(key(text)) || REGION_INDEX[country].get(key(text).replace(/^(estado|departamento|depto) (de |del )?/, "")) || text;
}
export function municipalityKey(value: unknown, region: unknown = "", country: Country = "MX"): string {
  const text = key(value).replace(/^(municipio|alcaldia|delegacion|ciudad|h) (de |del )?(?=(benito|cuauhtemoc|miguel|alvaro|coyoacan|iztapalapa|tlalpan|gustavo|venustiano|azcapotzalco|iztacalco|xochimilco|tlahuac|milpa|magdalena|la magdalena|cuajimalpa|veracruz|boca)\b)/, "")
    .replace(/^(municipio|alcaldia|delegacion) (de |del )?/, "");
  const r = canonicalRegion(region, country);
  // Tabasco tiene un municipio llamado Jalapa, distinto de Xalapa.
  if (country === "MX" && text === "jalapa" && r !== "Veracruz") return text;
  return CITIES_BY_REGION[r]?.[text] || CITIES[country][text] || text;
}
export function sameRegion(a: unknown, b: unknown, country: Country = "MX"): boolean {
  const x = key(canonicalRegion(a, country)); return !!x && x === key(canonicalRegion(b, country));
}
export function sameMunicipality(a: Row, b: Row, country: Country = "MX"): boolean {
  const x = municipalityKey(a.municipality, a.region, country); return !!x && x === municipalityKey(b.municipality, b.region, country);
}
// Mismo mercado: estado y municipio. Bogotá suele anunciarse como parte de Cundinamarca.
export function sameMarket(a: Row, b: Row, country: Country = "MX"): boolean {
  if (!sameMunicipality(a, b, country)) return false;
  if (country === "CO" && municipalityKey(a.municipality, a.region, "CO") === "bogota")
    return [a, b].every(x => ["Bogotá D.C.", "Cundinamarca"].includes(canonicalRegion(x.region, "CO")));
  return sameRegion(a.region, b.region, country);
}
// Clave de la base propia de comparables. La de México no lleva prefijo para conservar lo ya guardado.
export const marketKey = (s: Row): string => { const c = countryOf(s.country_code); return (c === "MX" ? "" : c.toLowerCase() + " ") + municipalityKey(s.municipality, s.region, c); };

// Cobertura de un perito: municipio (3), estado o departamento (2), todo el país (1), sin zona registrada (0) o fuera de zona (-1).
export function appraiserCoverage(regions: unknown, place: Row): number {
  const country = countryOf(place.country_code), list = (Array.isArray(regions) ? regions : []).map(x => String(x).trim()).filter(Boolean);
  if (!list.length) return country === "MX" ? 0 : -1;
  const region = key(canonicalRegion(place.region, country)), city = municipalityKey(place.municipality, place.region, country);
  let best = -1;
  for (const item of list) {
    const k = key(item), national = country === "CO" ? ["colombia", "toda colombia"] : ["nacional", "todo mexico", "republica mexicana", "mexico nacional"];
    if (city && municipalityKey(item, place.region, country) === city) best = Math.max(best, 3);
    if (region && key(canonicalRegion(item, country)) === region) best = Math.max(best, 2);
    if (national.includes(k)) best = Math.max(best, 1);
  }
  return best;
}
