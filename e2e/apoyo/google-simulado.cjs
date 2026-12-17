const fs = require("fs");
const { OAuth2Client } = require("/app/node_modules/google-auth-library");

OAuth2Client.prototype.getFederatedSignonCertsAsync = async () => ({
  certs: JSON.parse(fs.readFileSync("/e2e/google/certificados.json", "utf8")),
});
