import { vi } from "vitest";
import { HttpResponseError } from "@/shared/lib/http-response-error";
import { cajaBlanca } from "@/test-helpers/caja-blanca";

const memoria = new Map<IDBValidKey, unknown>();
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  set: async (clave: IDBValidKey, valor: unknown) => {
    memoria.set(clave, valor);
  },
  get: async (clave: IDBValidKey) => memoria.get(clave),
  del: async (clave: IDBValidKey) => {
    memoria.delete(clave);
  },
  keys: async () => [...memoria.keys()],
}));

const { enqueueAssessmentSave, flushAssessmentQueue, shouldQueueOffline } =
  await import("./offline-queue");

async function sincronizar(
  notas: number[],
  sinRed: number[] = [],
  evaluacionDeLaCola = "ev-1"
) {
  memoria.clear();
  for (const nota of notas) {
    await enqueueAssessmentSave({
      tool: "organizational",
      org: "demo",
      evaluationId: evaluacionDeLaCola,
      responses: nota,
      token: "token",
    });
  }
  const enviadas: number[] = [];
  const { succeeded, remaining } = await flushAssessmentQueue<number>(
    "ev-1",
    async ({ responses }) => {
      if (sinRed.includes(responses)) throw new Error("sin red");
      enviadas.push(responses);
    }
  );
  return {
    enviadas: enviadas.sort(),
    correctas: succeeded,
    pendientes: remaining,
  };
}

cajaBlanca(
  {
    codigo: "CB-22",
    nombre: "Envío de lo guardado sin conexión",
    archivo: "src/modules/realtime/infrastructure/offline-queue.ts",
    funcion: "flushAssessmentQueue",
  },
  [
    {
      id: "CB-22.1",
      tipo: "Camino feliz",
      camino: "1-2-3-4-2-3-4-2-5-6",
      caso: "Vuelve la red: envía todo y vacía la cola",
      entrada: "Dos guardados pendientes (notas 7 y 8)",
      esperado: { enviadas: [7, 8], correctas: 2, pendientes: 0 },
      ejecutar: () => sincronizar([7, 8]),
    },
    {
      id: "CB-22.2",
      tipo: "Límite",
      camino: "1-2-5-6",
      caso: "Cola vacía: no envía nada",
      entrada: "Cero guardados pendientes",
      esperado: { enviadas: [], correctas: 0, pendientes: 0 },
      ejecutar: () => sincronizar([]),
    },
    {
      id: "CB-22.3",
      tipo: "Error",
      camino: "1-2-3-4-2-3-2-5-6",
      caso: "Un envío falla: ese se queda en la cola y el otro no",
      entrada: "Notas 7 y 8; la 8 falla por red",
      esperado: { enviadas: [7], correctas: 1, pendientes: 1 },
      ejecutar: () => sincronizar([7, 8], [8]),
    },
    {
      id: "CB-22.4",
      tipo: "Límite",
      camino: "1-2-5-6",
      caso: "Lo pendiente es de otra evaluación: no se envía",
      entrada: "Un guardado de la evaluación ev-2",
      esperado: { enviadas: [], correctas: 0, pendientes: 0 },
      ejecutar: () => sincronizar([7], [], "ev-2"),
    },
    {
      id: "CB-22.5",
      tipo: "Error",
      camino: "No entra",
      caso: "El servidor rechazó el guardado: no se pone en la cola",
      entrada: "Respuesta 409 frente a una falla de red",
      esperado: { rechazo409: false, sinRed: true },
      ejecutar: () => ({
        rechazo409: shouldQueueOffline(
          new HttpResponseError(409, "Evaluación cerrada")
        ),
        sinRed: shouldQueueOffline(new TypeError("Failed to fetch")),
      }),
    },
  ]
);
