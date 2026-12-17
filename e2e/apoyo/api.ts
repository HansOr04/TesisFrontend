import { randomBytes } from "node:crypto";

const BASE = process.env.E2E_API_URL ?? "http://localhost:3200";

export type Herramienta = "organizational" | "capacity" | "risk";
export type Rol =
  "assessment_admin" | "assessment_evaluator" | "assessment_viewer";

export interface Cuenta {
  id: string;
  email: string;
  nombre: string;
  clave: string;
}

export interface Respuesta<T = any> {
  status: number;
  body: T;
}

export interface Indicador {
  id: string;
  code: string;
  name: string;
  weight: number | string;
  active: boolean;
  applicable: boolean;
}

export interface Seccion {
  id: string;
  number: number;
  name: string;
  weight: number | string;
  indicators: Indicador[];
}

export interface Evaluacion {
  id: string;
  status: string;
  template: { id: string; version: number; sections: Seccion[] };
}

const SUPERADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@evaluacion.local",
  clave: process.env.E2E_ADMIN_PASSWORD ?? "admin123",
};

export const superadmin = { ...SUPERADMIN, nombre: "Administrador Assessment" };

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const unico = (base: string) =>
  `${base}-${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;

export async function pedir<T = any>(
  metodo: string,
  ruta: string,
  opciones: { token?: string; cuerpo?: unknown } = {}
): Promise<Respuesta<T>> {
  const res = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers: {
      ...(opciones.cuerpo === undefined
        ? {}
        : { "Content-Type": "application/json" }),
      ...(opciones.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
    },
    body:
      opciones.cuerpo === undefined
        ? undefined
        : JSON.stringify(opciones.cuerpo),
  });
  const texto = await res.text();
  let body: unknown = texto;
  try {
    body = JSON.parse(texto);
  } catch {
    body = texto;
  }
  return { status: res.status, body: body as T };
}

export async function obtenerToken(email: string, clave: string) {
  for (let intento = 0; intento < 8; intento += 1) {
    const r = await pedir("POST", "/auth/login", {
      cuerpo: { email, password: clave },
    });
    if (r.status === 200) return r.body.accessToken as string;
    if (r.status !== 429) {
      throw new Error(`Ingreso rechazado (${r.status}) para ${email}`);
    }
    await pausa(10_000);
  }
  throw new Error(`Demasiados intentos de ingreso para ${email}`);
}

async function exigir<T>(promesa: Promise<Respuesta<T>>, codigos = [200, 201]) {
  const r = await promesa;
  if (!codigos.includes(r.status)) {
    throw new Error(
      `Respuesta inesperada ${r.status}: ${JSON.stringify(r.body)}`
    );
  }
  return r.body;
}

export class Proyecto {
  constructor(
    readonly id: string,
    readonly nombre: string,
    readonly admin: Cuenta,
    readonly token: string
  ) {}

  static async crear(tokenSuperadmin: string, prefijo = "e2e") {
    const id = unico(prefijo).slice(0, 32);
    const admin = {
      id: "",
      email: `admin@${id}.local`,
      nombre: "Administración de prueba",
      clave: unico("Clave"),
    };
    await exigir(
      pedir("POST", "/organisations", {
        token: tokenSuperadmin,
        cuerpo: {
          id,
          name: `Proyecto ${id}`,
          adminEmail: admin.email,
          adminName: admin.nombre,
          adminPassword: admin.clave,
        },
      })
    );
    const token = await obtenerToken(admin.email, admin.clave);
    return new Proyecto(id, `Proyecto ${id}`, admin, token);
  }

  pedir<T = any>(
    metodo: string,
    ruta: string,
    cuerpo?: unknown,
    token = this.token
  ) {
    return pedir<T>(metodo, `/${this.id}${ruta}`, { token, cuerpo });
  }

  async crearUsuario(rol: Rol = "assessment_evaluator"): Promise<Cuenta> {
    const base = unico("usuario");
    const cuenta = {
      email: `${base}@e2e.local`,
      nombre: `Persona ${base.slice(-6)}`,
      clave: unico("Clave"),
    };
    const body = await exigir(
      this.pedir("POST", "/users", {
        email: cuenta.email,
        name: cuenta.nombre,
        password: cuenta.clave,
        roleCode: rol,
      })
    );
    return { id: body.id, ...cuenta };
  }

  async crearPerfil(datos: Record<string, unknown> = {}, token = this.token) {
    return exigir(
      this.pedir(
        "POST",
        "/assessments/profiles",
        {
          name: unico("Cooperativa"),
          type: "ASSOCIATION",
          country: "EC",
          mainProduct: "cacao",
          memberCount: 30,
          ...datos,
        },
        token
      )
    ) as Promise<{ id: string; name: string }>;
  }

  async crearEvaluacion(
    herramienta: Herramienta,
    profileId: string,
    token = this.token
  ) {
    const creada = await exigir(
      this.pedir(
        "POST",
        `/assessments/${herramienta}/evaluations`,
        { profileId },
        token
      )
    );
    return this.leerEvaluacion(herramienta, creada.id);
  }

  async leerEvaluacion(herramienta: Herramienta, id: string) {
    return exigir(
      this.pedir<Evaluacion>(
        "GET",
        `/assessments/${herramienta}/evaluations/${id}`
      )
    );
  }

  calificar(
    herramienta: Herramienta,
    evaluacionId: string,
    notas: { indicador: Indicador; nota: number; manual?: boolean }[],
    token = this.token
  ) {
    return this.pedir(
      "PUT",
      `/assessments/${herramienta}/evaluations/${evaluacionId}/responses`,
      {
        responses: notas.map(({ indicador, nota, manual }) => ({
          indicatorId: indicador.id,
          score: nota,
          observation: `Observación del ${indicador.code}`,
          ...(manual === undefined ? {} : { manualCritical: manual }),
          ...(herramienta === "risk"
            ? { riskDescription: `Riesgo del ${indicador.code}` }
            : {}),
        })),
      },
      token
    );
  }

  async calificarTodo(
    herramienta: Herramienta,
    evaluacion: Evaluacion,
    nota: (i: Indicador, posicion: number, s: Seccion) => number
  ) {
    for (const s of evaluacion.template.sections) {
      const notas = s.indicators
        .filter((i) => i.active && i.applicable !== false)
        .map((indicador, posicion) => ({
          indicador,
          nota: nota(indicador, posicion, s),
        }));
      if (notas.length > 0) {
        await exigir(this.calificar(herramienta, evaluacion.id, notas));
      }
    }
  }

  completar(herramienta: Herramienta, evaluacionId: string) {
    return exigir(
      this.pedir(
        "POST",
        `/assessments/${herramienta}/evaluations/${evaluacionId}/complete`
      )
    );
  }

  async evaluacionCompletada(
    herramienta: Herramienta,
    profileId: string,
    nota: (i: Indicador, posicion: number, s: Seccion) => number = () => 8
  ) {
    const evaluacion = await this.crearEvaluacion(herramienta, profileId);
    await this.calificarTodo(herramienta, evaluacion, nota);
    await this.completar(herramienta, evaluacion.id);
    return evaluacion;
  }
}
