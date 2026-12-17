import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

export type TipoCaso = "Camino feliz" | "Error" | "Límite";

export interface UnidadProbada {
  codigo: string;
  nombre: string;
  archivo: string;
  funcion: string;
}

export interface CasoCajaBlanca {
  id: string;
  tipo: TipoCaso;
  camino: string;
  caso: string;
  entrada: string;
  esperado: unknown;
  ejecutar: () => unknown;
}

export function cajaBlanca(unidad: UnidadProbada, casos: CasoCajaBlanca[]) {
  const registro: Record<string, unknown>[] = [];

  describe(`${unidad.codigo} ${unidad.nombre}`, () => {
    it.each(casos.map((c) => [c.id, c.tipo, c.caso, c] as const))(
      "%s · %s · %s",
      async (_id, _tipo, _caso, caso) => {
        const inicio = performance.now();
        const obtenido = await caso.ejecutar();
        const ms = performance.now() - inicio;
        let aprobado = false;
        try {
          expect(obtenido).toEqual(caso.esperado);
          aprobado = true;
        } finally {
          registro.push({
            id: caso.id,
            tipo: caso.tipo,
            camino: caso.camino,
            caso: caso.caso,
            entrada: caso.entrada,
            esperado: caso.esperado,
            obtenido,
            resultado: aprobado ? "Aprobado" : "Fallido",
            ejecutado: new Date(performance.timeOrigin + inicio).toISOString(),
            ms: Number(ms.toFixed(2)),
          });
        }
      }
    );

    afterAll(() => {
      const carpeta = process.env.CAJA_BLANCA_SALIDA;
      if (!carpeta) return;
      mkdirSync(carpeta, { recursive: true });
      writeFileSync(
        join(carpeta, `${unidad.codigo}.json`),
        JSON.stringify({ ...unidad, casos: registro }, null, 2)
      );
    });
  });
}
