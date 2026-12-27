import { createServer as createHttpServer } from "node:http";
import { pathToFileURL } from "node:url";

const VERSION = process.env.APP_VERSION ?? "0.1.0";
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1];

function escapeLabel(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n");
}

const versionLabel = `version="${escapeLabel(VERSION)}"`;

function fakeTemperature() {
  const minutes = Date.now() / 60000;
  return Number((21.5 + Math.sin(minutes / 10) * 1.5).toFixed(2));
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body) + "\n");
}

export function createServer() {
  let requests = 0;
  let errors = 0;
  let completed = 0;
  let durationSum = 0;
  const bucketCounts = new Array(BUCKETS.length).fill(0);

  return createHttpServer((req, res) => {
    const started = performance.now();
    requests += 1;

    res.on("finish", () => {
      const seconds = (performance.now() - started) / 1000;
      completed += 1;
      durationSum += seconds;
      BUCKETS.forEach((bucket, index) => {
        if (seconds <= bucket) bucketCounts[index] += 1;
      });
      if (res.statusCode >= 500) errors += 1;
    });

    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method !== "GET") {
      sendJson(res, 405, { error: "method_not_allowed" });
      return;
    }

    if (url.pathname === "/health") {
      sendJson(res, 200, { status: "ok", version: VERSION });
      return;
    }

    if (url.pathname === "/metrics") {
      const lines = [
        "# HELP app_requests_total Nombre total de requetes recues.",
        "# TYPE app_requests_total counter",
        `app_requests_total{${versionLabel}} ${requests}`,
        "# HELP app_errors_total Nombre total de reponses en erreur serveur.",
        "# TYPE app_errors_total counter",
        `app_errors_total{${versionLabel}} ${errors}`,
        "# HELP app_request_duration_seconds Duree des requetes en secondes.",
        "# TYPE app_request_duration_seconds histogram",
        ...BUCKETS.map(
          (bucket, index) =>
            `app_request_duration_seconds_bucket{${versionLabel},le="${bucket}"} ${bucketCounts[index]}`,
        ),
        `app_request_duration_seconds_bucket{${versionLabel},le="+Inf"} ${completed}`,
        `app_request_duration_seconds_sum{${versionLabel}} ${durationSum}`,
        `app_request_duration_seconds_count{${versionLabel}} ${completed}`,
        "# HELP app_sensor_temperature_celsius Fausse temperature du capteur.",
        "# TYPE app_sensor_temperature_celsius gauge",
        `app_sensor_temperature_celsius{${versionLabel}} ${fakeTemperature()}`,
      ];
      res.writeHead(200, {
        "content-type": "text/plain; version=0.0.4; charset=utf-8",
      });
      res.end(lines.join("\n") + "\n");
      return;
    }

    if (url.pathname === "/") {
      sendJson(res, 200, {
        app: "fleet-app",
        version: VERSION,
        sensor: { temperature_celsius: fakeTemperature() },
      });
      return;
    }

    sendJson(res, 404, { error: "not_found" });
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`fleet-app ${VERSION} ecoute sur http://${HOST}:${PORT}`);
  });
}
