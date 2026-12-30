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

async function withServer(options, run) {
  const testServer = createServer(options);
  await new Promise((resolve) => testServer.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${testServer.address().port}`;
  try {
    await run(url);
  } finally {
    testServer.closeAllConnections();
    await new Promise((resolve) => testServer.close(resolve));
  }
}

test("version piegee : ERROR_RATE=1 donne 500 sur / mais /health reste ok", async () => {
  await withServer({ errorRate: 1 }, async (url) => {
    const root = await fetch(`${url}/`);
    assert.equal(root.status, 500);
    const rootBody = await root.json();
    assert.equal(rootBody.error, "injected_error");

    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);

    const metrics = await fetch(`${url}/metrics`);
    assert.equal(metrics.status, 200);
    const body = await metrics.text();
    assert.match(body, /app_errors_total\{version="[^"]+"\} 1/);
  });
});

test("version piegee : le tirage decide selon ERROR_RATE", async () => {
  await withServer({ errorRate: 0.3, random: () => 0.1 }, async (url) => {
    const response = await fetch(`${url}/`);
    assert.equal(response.status, 500);
    await response.text();
  });
  await withServer({ errorRate: 0.3, random: () => 0.9 }, async (url) => {
    const response = await fetch(`${url}/`);
    assert.equal(response.status, 200);
    await response.text();
  });
});

test("version piegee : LATENCY_MS retarde / mais pas /health", async () => {
  await withServer({ latencyMs: 80 }, async (url) => {
    const started = performance.now();
    const root = await fetch(`${url}/`);
    const rootMs = performance.now() - started;
    assert.equal(root.status, 200);
    await root.text();
    assert.ok(rootMs >= 70, `delai mesure ${rootMs} ms`);

    const healthStarted = performance.now();
    const health = await fetch(`${url}/health`);
    const healthMs = performance.now() - healthStarted;
    assert.equal(health.status, 200);
    await health.text();
    assert.ok(healthMs < 70, `health mesure ${healthMs} ms`);
  });
});
