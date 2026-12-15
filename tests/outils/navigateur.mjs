// Outils partagés : petit serveur statique et Chrome sans fenêtre piloté par le protocole DevTools.
import { createServer } from "node:http";
import { readFile, stat, mkdtemp, rm } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { statSync } from "node:fs";

export const RACINE = new URL("../..", import.meta.url).pathname;

export const CHROME =
  process.env.CHROME_PATH ||
  ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find(
    (p) => {
      try {
        return statSync(p).isFile();
      } catch {
        return false;
      }
    }
  );

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };

// Sert le dossier du projet. `routes` permet d'ajouter un faux point d'arrivée (ex. le script Google).
export function servir(routes = {}) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (routes[url.pathname]) return routes[url.pathname](req, res);
    // Les essais de la page ne dépendent pas de l'heure réelle : formulaire ouvert, sauf si un test sert sa propre date.
    if (url.pathname === "/lib/cloture.mjs") {
      const vrai = await readFile(join(RACINE, "lib/cloture.mjs"), "utf8");
      res.writeHead(200, { "content-type": "text/javascript" });
      return res.end(vrai.replace(/export const CLOTURE = "[^"]*";/, `export const CLOTURE = "";`));
    }
    let p = normalize(join(RACINE, decodeURIComponent(url.pathname)));
    // RACINE finit par « / » : un dossier voisin au nom proche (…-ong-aicha2) n'est pas servi.
    if (!RACINE.endsWith("/") || !p.startsWith(RACINE)) {
      res.writeHead(403);
      return res.end();
    }
    try {
      if ((await stat(p)).isDirectory()) p = join(p, "index.html");
      res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" });
      res.end(await readFile(p));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

export async function lancer() {
  if (!CHROME) throw new Error("Google Chrome introuvable (variable CHROME_PATH)");
  const dir = await mkdtemp(join(tmpdir(), "cand-"));
  const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--hide-scrollbars", "--no-sandbox", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, ko) => {
    let buf = "";
    proc.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/ws:\/\/[^\s]+/);
      if (m) ok(m[0]);
    });
    setTimeout(() => ko(new Error("Chrome ne démarre pas")), 15000);
  });
  const port = new URL(wsUrl).port;
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((ok) => ws.addEventListener("open", ok));
  let id = 0;
  const pending = new Map();
  const listeners = [];
  const journal = [];
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else {
      if (msg.method === "Runtime.exceptionThrown") journal.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") journal.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
      if (msg.method === "Network.requestWillBeSent") journal.requetes = [...(journal.requetes || []), msg.params.request.url];
      listeners.forEach((l) => l(msg));
    }
  });
  const send = (method, params = {}) =>
    new Promise((ok, ko) => {
      const n = ++id;
      pending.set(n, (m) => (m.error ? ko(new Error(m.error.message)) : ok(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const once = (method) => new Promise((ok) => listeners.push((m) => m.method === method && ok(m)));
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  const fermer = async () => {
    ws.close();
    proc.kill();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  };
  const ecouteur = (fn) => {
    listeners.push(fn);
    return () => listeners.splice(listeners.indexOf(fn), 1);
  };
  return { send, once, ecouteur, fermer, journal };
}

export async function ouvrir(b, url, largeur = 375, hauteur = 812) {
  await b.send("Emulation.setDeviceMetricsOverride", { width: largeur, height: hauteur, deviceScaleFactor: 1, mobile: largeur < 768 });
  const charge = b.once("Page.loadEventFired");
  await b.send("Page.navigate", { url });
  await charge;
  await new Promise((r) => setTimeout(r, 200));
}

export async function evaluer(b, expression) {
  const r = await b.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
