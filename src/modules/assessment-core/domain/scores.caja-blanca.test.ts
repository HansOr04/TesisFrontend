import { cajaBlanca } from "@/test-helpers/caja-blanca";
import { observationAfterRescore } from "./rescore";
import { weightedSectionAverage } from "./section-average";

const promedio = (pares: [peso: number, nota: number | null][]) =>
  weightedSectionAverage(
    pares.map(([weight], i) => ({ id: `k${i}`, weight })),
    Object.fromEntries(pares.map(([, score], i) => [`k${i}`, { score }]))
  );

cajaBlanca(
  {
    codigo: "CB-17",
    nombre: "Promedio de la dimensión mientras se califica",
    archivo: "src/modules/assessment-core/domain/section-average.ts",
    funcion: "weightedSectionAverage",
  },
  [
    {
      id: "CB-17.1",
      tipo: "Camino feliz",
      camino: "1-2-3-4-2-3-4-2-5-6-8",
      caso: "Pondera las notas por su peso",
      entrada: "Pesos 1 y 3; notas 4 y 8",
      esperado: 7,
      ejecutar: () =>
        promedio([
          [1, 4],
          [3, 8],
        ]),
    },
    {
      id: "CB-17.2",
      tipo: "Camino feliz",
      camino: "1-2-3-4-2-3-2-5-6-8",
      caso: "Un KPI sin nota no baja el promedio",
      entrada: "Pesos 1 y 1; notas 8 y sin calificar",
      esperado: 8,
      ejecutar: () =>
        promedio([
          [1, 8],
          [1, null],
        ]),
    },
    {
      id: "CB-17.3",
      tipo: "Límite",
      camino: "1-2-5-7-8",
      caso: "Dimensión sin KPI: el ciclo no se ejecuta",
      entrada: "Lista vacía",
      esperado: 0,
      ejecutar: () => promedio([]),
    },
    {
      id: "CB-17.4",
      tipo: "Límite",
      camino: "1-2-3-2-5-7-8",
      caso: "Ningún KPI calificado todavía",
      entrada: "Un KPI sin nota",
      esperado: 0,
      ejecutar: () => promedio([[1, null]]),
    },
    {
      id: "CB-17.5",
      tipo: "Error",
      camino: "1-2-3-4-2-5-7-8",
      caso: "Peso cero: no divide entre cero",
      entrada: "Peso 0, nota 9",
      esperado: 0,
      ejecutar: () => promedio([[0, 9]]),
    },
  ]
);

cajaBlanca(
  {
    codigo: "CB-18",
    nombre: "Observación al cambiar una nota",
    archivo: "src/modules/assessment-core/domain/rescore.ts",
    funcion: "observationAfterRescore",
  },
  [
    {
      id: "CB-18.1",
      tipo: "Camino feliz",
      camino: "1-2-3-5",
      caso: "La nota cambia: pide una observación nueva",
      entrada: "De 7 a 9, con observación «Cumple»",
      esperado: "",
      ejecutar: () => observationAfterRescore(7, 9, "Cumple"),
    },
    {
      id: "CB-18.2",
      tipo: "Camino feliz",
      camino: "1-4-5",
      caso: "Primera nota: conserva lo que ya se escribió",
      entrada: "Sin nota previa, nota 6",
      esperado: "Cumple",
      ejecutar: () => observationAfterRescore(null, 6, "Cumple"),
    },
    {
      id: "CB-18.3",
      tipo: "Límite",
      camino: "1-2-4-5",
      caso: "Se elige la misma nota: no borra nada",
      entrada: "De 7 a 7",
      esperado: "Cumple",
      ejecutar: () => observationAfterRescore(7, 7, "Cumple"),
    },
    {
      id: "CB-18.4",
      tipo: "Límite",
      camino: "1-2-3-5",
      caso: "Cambia un solo punto, de crítico a no crítico",
      entrada: "De 5 a 6",
      esperado: "",
      ejecutar: () => observationAfterRescore(5, 6, "Cumple"),
    },
  ]
);
