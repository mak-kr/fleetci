import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";

let server;
let baseUrl;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

test("GET /health repond ok avec la version", async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "ok");
  assert.equal(typeof body.version, "string");
});

test("GET / donne une fausse temperature de capteur", async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.app, "fleet-app");
  assert.equal(typeof body.sensor.temperature_celsius, "number");
  assert.ok(body.sensor.temperature_celsius >= 20);
  assert.ok(body.sensor.temperature_celsius <= 23);
});

test("GET /metrics donne les metriques Prometheus du contrat", async () => {
  const response = await fetch(`${baseUrl}/metrics`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/plain/);
  const body = await response.text();
  assert.match(body, /app_requests_total\{version="[^"]+"\} \d+/);
  assert.match(body, /app_errors_total\{version="[^"]+"\} \d+/);
  assert.match(body, /app_request_duration_seconds_count\{version="[^"]+"\} \d+/);
  assert.match(body, /app_sensor_temperature_celsius\{version="[^"]+"\} [\d.]+/);
});
