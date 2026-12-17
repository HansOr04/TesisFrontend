import { createSign, generateKeyPairSync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { BrowserContext } from "@playwright/test";

const CLIENTE = "cliente-simulado.apps.googleusercontent.com";
const CARPETA = resolve(process.cwd(), "reports/e2e/google");

const BOTON = `
  window.google = { accounts: { id: {
    initialize: (c) => { window.alElegirCuenta = c.callback; },
    renderButton: (lugar) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Google (simulado)";
      b.style.cssText = "border:1px solid #dadce0;border-radius:4px;padding:8px 24px";
      b.onclick = async () => window.alElegirCuenta({
        credential: await window.credencialDeGoogle(),
      });
      lugar.replaceChildren(b);
    },
  } } };
`;

export function emisorDeGoogle() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  mkdirSync(CARPETA, { recursive: true });
  writeFileSync(
    resolve(CARPETA, "certificados.json"),
    JSON.stringify({
      simulada: publicKey.export({ type: "spki", format: "pem" }),
    })
  );
  return (datos: { sub: string; email: string; aud?: string }) => {
    const ahora = Math.floor(Date.now() / 1000);
    const parte = (x: object) =>
      Buffer.from(JSON.stringify(x)).toString("base64url");
    const cuerpo = `${parte({ alg: "RS256", kid: "simulada", typ: "JWT" })}.${parte(
      {
        iss: "https://accounts.google.com",
        aud: CLIENTE,
        iat: ahora - 10,
        exp: ahora + 3600,
        email_verified: true,
        ...datos,
      }
    )}`;
    const firma = createSign("RSA-SHA256").update(cuerpo).sign(privateKey);
    return `${cuerpo}.${firma.toString("base64url")}`;
  };
}

export function simularBotonDeGoogle(contexto: BrowserContext) {
  return contexto.route("https://accounts.google.com/**", (ruta) =>
    ruta.fulfill({ contentType: "text/javascript", body: BOTON })
  );
}
