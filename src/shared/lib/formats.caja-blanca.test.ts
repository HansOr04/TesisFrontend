import { cajaBlanca } from "@/test-helpers/caja-blanca";
import { formatDateOnly } from "./date-only";
import { webUrl } from "./web-url";

const fecha = (valor: string) => formatDateOnly(valor, "es-EC");

cajaBlanca(
  {
    codigo: "CB-19",
    nombre: "Fecha sin corrimiento de día",
    archivo: "src/shared/lib/date-only.ts",
    funcion: "parseDateOnly, formatDateOnly",
  },
  [
    {
      id: "CB-19.1",
      tipo: "Camino feliz",
      camino: "1-3-4-6-7",
      caso: "Muestra el mismo día que se guardó",
      entrada: "2026-12-15",
      esperado: "15/12/2026",
      ejecutar: () => fecha("2026-12-15"),
    },
    {
      id: "CB-19.2",
      tipo: "Límite",
      camino: "1-3-4-6-7",
      caso: "Medianoche UTC del 1 de enero: no retrocede de año",
      entrada: "2027-01-01T00:00:00.000Z",
      esperado: "1/1/2027",
      ejecutar: () => fecha("2027-01-01T00:00:00.000Z"),
    },
    {
      id: "CB-19.3",
      tipo: "Límite",
      camino: "1-3-4-6-7",
      caso: "Último día de febrero en año bisiesto",
      entrada: "2028-02-29",
      esperado: "29/2/2028",
      ejecutar: () => fecha("2028-02-29"),
    },
    {
      id: "CB-19.4",
      tipo: "Error",
      camino: "1-2-4-5-7",
      caso: "Texto que no es una fecha",
      entrada: "«pendiente»",
      esperado: "—",
      ejecutar: () => fecha("pendiente"),
    },
    {
      id: "CB-19.5",
      tipo: "Error",
      camino: "1-2-4-5-7",
      caso: "Fecha vacía",
      entrada: "Texto vacío",
      esperado: "—",
      ejecutar: () => fecha(""),
    },
  ]
);

cajaBlanca(
  {
    codigo: "CB-20",
    nombre: "Enlace de evidencia seguro",
    archivo: "src/shared/lib/web-url.ts",
    funcion: "webUrl",
  },
  [
    {
      id: "CB-20.1",
      tipo: "Camino feliz",
      camino: "1-3-5-7",
      caso: "Enlace https",
      entrada: "https://ejemplo.org/acta.pdf",
      esperado: "https://ejemplo.org/acta.pdf",
      ejecutar: () => webUrl("https://ejemplo.org/acta.pdf"),
    },
    {
      id: "CB-20.2",
      tipo: "Camino feliz",
      camino: "1-3-4-5-7",
      caso: "Enlace http",
      entrada: "http://ejemplo.org/",
      esperado: "http://ejemplo.org/",
      ejecutar: () => webUrl("http://ejemplo.org/"),
    },
    {
      id: "CB-20.3",
      tipo: "Límite",
      camino: "1-3-5-7",
      caso: "Con espacios alrededor: los quita",
      entrada: "«  https://ejemplo.org/  »",
      esperado: "https://ejemplo.org/",
      ejecutar: () => webUrl("  https://ejemplo.org/  "),
    },
    {
      id: "CB-20.4",
      tipo: "Error",
      camino: "1-3-4-6-7",
      caso: "Enlace que ejecuta código: no se muestra",
      entrada: "javascript:alert(1)",
      esperado: null,
      ejecutar: () => webUrl("javascript:alert(1)"),
    },
    {
      id: "CB-20.5",
      tipo: "Error",
      camino: "1-2-7",
      caso: "Texto que no es un enlace",
      entrada: "Acta firmada",
      esperado: null,
      ejecutar: () => webUrl("Acta firmada"),
    },
    {
      id: "CB-20.6",
      tipo: "Límite",
      camino: "1-2-7",
      caso: "Sin enlace",
      entrada: "null",
      esperado: null,
      ejecutar: () => webUrl(null),
    },
  ]
);
