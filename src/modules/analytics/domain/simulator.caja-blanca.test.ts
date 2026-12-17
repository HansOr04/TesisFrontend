import { cajaBlanca } from "@/test-helpers/caja-blanca";
import { marginalGain, type SimSection } from "./simulator";

const seccion = (number: number, weight: number, pesos: number[]) => ({
  number,
  name: `Dimensión ${number}`,
  weight,
  indicators: pesos.map((peso, i) => ({
    id: `k${number}${i + 1}`,
    code: `${number}.${i + 1}`,
    name: "KPI",
    weight: peso,
    score: 5,
  })),
});

const ganancia = (secciones: SimSection[], id: string) =>
  marginalGain(secciones, id);

cajaBlanca(
  {
    codigo: "CB-21",
    nombre: "Cuánto sube el puntaje global por cada punto",
    archivo: "src/modules/analytics/domain/simulator.ts",
    funcion: "marginalGain",
  },
  [
    {
      id: "CB-21.1",
      tipo: "Camino feliz",
      camino: "1-3-5-6",
      caso: "Dos dimensiones de dos KPI con el mismo peso",
      entrada: "KPI k11: 1/2 de su dimensión, que es 1/2 del total",
      esperado: 0.25,
      ejecutar: () =>
        ganancia([seccion(1, 1, [1, 1]), seccion(2, 1, [1, 1])], "k11"),
    },
    {
      id: "CB-21.2",
      tipo: "Límite",
      camino: "1-3-5-6",
      caso: "Un solo KPI: cada punto sube un punto entero",
      entrada: "Una dimensión con un KPI",
      esperado: 1,
      ejecutar: () => ganancia([seccion(1, 1, [1])], "k11"),
    },
    {
      id: "CB-21.3",
      tipo: "Límite",
      camino: "1-3-5-6",
      caso: "Una dimensión sin KPI no reparte peso",
      entrada: "Dimensión 1 con un KPI y dimensión 2 vacía",
      esperado: 1,
      ejecutar: () => ganancia([seccion(1, 1, [1]), seccion(2, 1, [])], "k11"),
    },
    {
      id: "CB-21.4",
      tipo: "Error",
      camino: "1-2-6",
      caso: "El KPI no está en ninguna dimensión",
      entrada: "KPI «ajeno»",
      esperado: 0,
      ejecutar: () => ganancia([seccion(1, 1, [1])], "ajeno"),
    },
    {
      id: "CB-21.5",
      tipo: "Error",
      camino: "1-3-4-6",
      caso: "Pesos en cero: no divide entre cero",
      entrada: "Dimensión con un KPI de peso 0",
      esperado: 0,
      ejecutar: () => ganancia([seccion(1, 1, [0])], "k11"),
    },
  ]
);
