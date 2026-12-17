import type { Locator, Page, Response, TestInfo } from "@playwright/test";
import { expect } from "@playwright/test";
import type { Respuesta } from "./api";

interface Llamada {
  quien?: string;
  pedido: string;
  envia?: unknown;
  estado: number;
  recibe?: unknown;
}

interface Contenido {
  llamadas?: Llamada[];
  columnas?: string[];
  filas?: (string | number | boolean | null | undefined)[][];
  nota?: string;
}

const SECRETOS = /token|password|clave|contraseña|credential/i;
const MAXIMO = 900;

export async function capturar(page: Page, esperaRed = 5_000) {
  if (esperaRed > 0) {
    await page
      .waitForLoadState("networkidle", { timeout: esperaRed })
      .catch(() => undefined);
  }
  await page
    .waitForFunction(
      () => {
        const cargando = /(Cargando|Loading|Calculando)[^\n]*(…|\.\.\.)/;
        if (cargando.test(document.body.innerText)) return false;
        const quietas = document.getAnimations().every((a) => {
          const fin = a.effect?.getComputedTiming().endTime;
          return a.playState !== "running" || fin === Infinity;
        });
        const visibles = [
          ...document.querySelectorAll<HTMLElement>("[style*=opacity]"),
        ].every((e) => Number(e.style.opacity || 1) === 1);
        return quietas && visibles;
      },
      undefined,
      { timeout: esperaRed || 1_000 }
    )
    .catch(() => undefined);
  return page.screenshot({ animations: "disabled" });
}

export async function marcarYCapturar(
  info: TestInfo,
  page: Page,
  nombre: string,
  ...marcas: Locator[]
) {
  const esAviso =
    marcas.length > 0 &&
    (await marcas[0]
      .first()
      .evaluate((e) => !!e.closest("[data-sonner-toast], [role=status], li")));
  if (marcas.length > 0) {
    await marcas[0]
      .first()
      .evaluate((e) =>
        e.scrollIntoView({ block: "center", behavior: "instant" })
      );
    await page.waitForTimeout(400);
  }
  if (!esAviso) {
    await page
      .waitForLoadState("networkidle", { timeout: 3_000 })
      .catch(() => undefined);
  }
  if (marcas.length > 0) {
    await expect(marcas[0].first()).toBeInViewport({ ratio: 0.3 });
  }
  for (const marca of marcas) {
    for (const uno of await marca.all()) {
      const caja = await uno.evaluate((e) => {
        const { x, y, width, height } = (
          e.closest("li[data-state]") ?? e
        ).getBoundingClientRect();
        return { x, y, width, height };
      });
      if (!caja.width) continue;
      await page.evaluate(({ x, y, width, height }) => {
        const marco = document.createElement("div");
        marco.dataset.evidencia = "";
        marco.style.cssText = `position:fixed;left:${x - 5}px;top:${y - 5}px;width:${width + 10}px;height:${height + 10}px;border:3px solid #e11d48;border-radius:8px;z-index:2147483647;pointer-events:none;box-sizing:border-box`;
        document.body.append(marco);
      }, caja);
    }
  }
  await info.attach(nombre, {
    body: await capturar(page, esAviso ? 0 : undefined),
    contentType: "image/png",
  });
  if (marcas.length > 0) await expect(marcas[0].first()).toBeVisible();
  await page.evaluate(() =>
    document.querySelectorAll("[data-evidencia]").forEach((e) => e.remove())
  );
}

const seguro = (texto: string) =>
  texto.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!
  );

const comoTexto = (dato: unknown) => {
  const texto =
    typeof dato === "string"
      ? dato
      : JSON.stringify(
          dato,
          (k, v) => (SECRETOS.test(k) && typeof v === "string" ? "••••••" : v),
          2
        );
  return seguro(texto.length > MAXIMO ? `${texto.slice(0, MAXIMO)}\n…` : texto);
};

const llamadaHtml = (l: Llamada) => `<section>
  ${l.quien ? `<p class="quien">${seguro(l.quien)}</p>` : ""}
  <div class="linea"><code>${seguro(l.pedido)}</code><b class="${l.estado < 400 ? "bien" : "rechazo"}">${l.estado}</b></div>
  ${l.envia === undefined ? "" : `<h2>Envía</h2><pre>${comoTexto(l.envia)}</pre>`}
  ${l.recibe === undefined ? "" : `<h2>Responde</h2><pre>${comoTexto(l.recibe)}</pre>`}
</section>`;

const ESTILO = `body{margin:0;background:#f5f8f7;font:16px/1.45 system-ui,sans-serif;color:#17302b}
main{width:1000px;padding:28px 32px;box-sizing:border-box}
h1{font-size:22px;margin:0 0 4px}.sub{margin:0 0 18px;color:#5b6f6a}
section{background:#fff;border:1px solid #d8e3df;border-radius:10px;padding:14px 18px;margin:0 0 14px}
.quien{margin:0 0 6px;font-weight:600}.linea{display:flex;justify-content:space-between;align-items:center;gap:16px}
code{font:15px ui-monospace,monospace;overflow-wrap:anywhere}
b{border-radius:6px;padding:3px 12px;color:#fff;font-size:17px}.bien{background:#15803d}.rechazo{background:#be123c}
h2{font-size:13px;margin:12px 0 4px;color:#5b6f6a}
pre{margin:0;background:#f1f5f4;border-radius:6px;padding:10px 12px;font:13.5px/1.45 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #d8e3df}
th,td{text-align:left;padding:8px 12px;border-bottom:1px solid #e3ebe8;overflow-wrap:break-word}th{background:#e8f1ee}
.nota{margin:14px 0 0;color:#3d524d}`;

export async function ficha(
  info: TestInfo,
  page: Page,
  nombre: string,
  contenido: Contenido
) {
  const hoja = await page.context().browser()!.newPage();
  const filas = (contenido.filas ?? [])
    .map(
      (f) =>
        `<tr>${f.map((c) => `<td>${seguro(String(c ?? "—"))}</td>`).join("")}</tr>`
    )
    .join("");
  const tabla = contenido.columnas
    ? `<table><tr>${contenido.columnas.map((c) => `<th>${seguro(c)}</th>`).join("")}</tr>${filas}</table>`
    : "";
  await hoja.setContent(`<style>${ESTILO}</style><main>
    <h1>${seguro(nombre)}</h1>
    <p class="sub">Datos obtenidos del servidor durante la prueba. No es una pantalla de la plataforma.</p>
    ${(contenido.llamadas ?? []).map(llamadaHtml).join("")}${tabla}
    ${contenido.nota ? `<p class="nota">${seguro(contenido.nota)}</p>` : ""}
  </main>`);
  await info.attach(nombre, {
    body: await hoja.locator("main").screenshot(),
    contentType: "image/png",
  });
  await hoja.close();
}

export const llamada = (
  quien: string,
  pedido: string,
  r: Respuesta,
  envia?: unknown
): Llamada => ({ quien, pedido, envia, estado: r.status, recibe: r.body });

export async function delNavegador(
  quien: string,
  r: Response
): Promise<Llamada> {
  const texto = await r.text().catch(() => "");
  let recibe: unknown = texto;
  try {
    recibe = JSON.parse(texto);
  } catch {
    recibe = texto || undefined;
  }
  let envia: unknown;
  try {
    envia = r.request().postDataJSON() ?? undefined;
  } catch {
    envia = undefined;
  }
  return {
    quien,
    pedido: `${r.request().method()} ${new URL(r.url()).pathname}`,
    envia,
    estado: r.status(),
    recibe,
  };
}
