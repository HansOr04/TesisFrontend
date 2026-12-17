import { execFileSync } from "node:child_process";

export const partes = (ruta: string, patron: string) =>
  execFileSync("unzip", ["-p", ruta, patron], {
    maxBuffer: 64 * 1024 * 1024,
  }).toString("utf8");

export const textos = (xml: string) =>
  [...xml.matchAll(/<(?:a:)?t(?: [^>]*)?>([^<]*)<\/(?:a:)?t>/g)].map((m) =>
    m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")
  );

const columna = (celda: string) =>
  [...celda.match(/[A-Z]+/)![0]].reduce(
    (n, letra) => n * 26 + letra.charCodeAt(0) - 64,
    0
  ) - 1;

export function filasDeHoja(ruta: string, hoja: number) {
  const compartidos = [
    ...partes(ruta, "xl/sharedStrings.xml").matchAll(/<si>(.*?)<\/si>/gs),
  ].map((m) => textos(m[1]).join(""));
  const xml = partes(ruta, `xl/worksheets/sheet${hoja}.xml`);
  return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map((fila) => {
    const celdas: string[] = [];
    for (const c of fila[1].matchAll(
      /<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs
    )) {
      const valor = c[3]?.match(/<v>(.*?)<\/v>/s)?.[1] ?? "";
      celdas[columna(c[1])] = c[2].includes('t="s"')
        ? (compartidos[Number(valor)] ?? "")
        : valor || textos(c[3] ?? "").join("");
    }
    return Array.from(celdas, (c) => c ?? "");
  });
}
