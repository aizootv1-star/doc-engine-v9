#!/usr/bin/env node
/**
 * High-speed parallel headless Chrome CDP renderer with HTTP static serving & WebGL2 support.
 * Shards arbitrary frame lists or full 1080p 60fps sequences across N parallel Chrome instances.
 * Fails loudly if `window.setFrame` never registers (zero blank-frame silent captures).
 */
import fs from "fs";
import http from "http";
import path from "path";
import os from "os";
import { spawn } from "child_process";

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".glb": "model/gltf-binary",
  ".hdr": "application/octet-stream",
};

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/data/user/0/ai.antigem/files/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Chrome/Chromium executable not found. Set CHROME_PATH env var.");
}

function parseArgs(argv) {
  const out = { width: 1920, height: 1080, workers: 4, query: "capture=1", frames: "all", total: 1920, format: "png" };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--html") out.html = argv[++i];
    else if (k === "--out") out.out = argv[++i];
    else if (k === "--width") out.width = parseInt(argv[++i], 10);
    else if (k === "--height") out.height = parseInt(argv[++i], 10);
    else if (k === "--workers") out.workers = parseInt(argv[++i], 10);
    else if (k === "--query") out.query = argv[++i];
    else if (k === "--frames") out.frames = argv[++i];
    else if (k === "--total") out.total = parseInt(argv[++i], 10);
    else if (k === "--format") out.format = argv[++i];
    else if (k === "--help" || k === "-h") out.help = true;
  }
  return out;
}

async function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const filePath = path.resolve(rootDir, "." + path.posix.normalize("/" + reqPath));
    if (!filePath.startsWith(rootDir + path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return server;
}

async function runWorker(workerId, frameList, opts, basePort, chromeBin, pageUrl) {
  const port = basePort + workerId;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cdp_w${workerId}_`));
  const glFlags = process.platform === "darwin"
    ? ["--use-angle=metal"]
    : process.platform === "win32"
      ? ["--use-angle=d3d11"]
      : ["--use-gl=angle", "--use-angle=swiftshader"];
  const chromeArgs = [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu-sandbox",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    ...glFlags,
    `--remote-debugging-port=${port}`,
    `--window-size=${opts.width},${opts.height}`,
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${userDataDir}`,
    "about:blank"
  ];

  const chrome = spawn(chromeBin, chromeArgs, { stdio: "ignore" });
  try {
    let wsUrl = null;
    for (let i = 0; i < 80; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json`);
        if (res.ok) {
          const list = await res.json();
          const page = list.find(t => t.type === "page");
          if (page && page.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
        }
      } catch {}
      await new Promise(r => setTimeout(r, 100));
    }
    if (!wsUrl) throw new Error(`Worker ${workerId}: Chrome CDP failed to start`);

    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });

    let mid = 1;
    const pending = new Map();
    const failAll = (err) => {
      for (const { rej } of pending.values()) rej(err);
      pending.clear();
    };
    ws.addEventListener("error", () => failAll(new Error(`Worker ${workerId}: CDP WebSocket error`)));
    ws.addEventListener("close", (ev) => failAll(new Error(`Worker ${workerId}: CDP WebSocket closed (code ${ev.code})`)));
    ws.addEventListener("message", ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id);
        pending.delete(m.id);
        m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
      }
    });
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = mid++;
      const timer = setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          rej(new Error(`Worker ${workerId}: CDP timeout on ${method}`));
        }
      }, 30000);
      pending.set(id, {
        res: (v) => { clearTimeout(timer); res(v); },
        rej: (e) => { clearTimeout(timer); rej(e); }
      });
      ws.send(JSON.stringify({ id, method, params }));
    });

    await send("Emulation.setDeviceMetricsOverride", {
      width: opts.width, height: opts.height, deviceScaleFactor: 1, mobile: false
    });
    await send("Page.enable");
    await send("Page.navigate", { url: pageUrl });
    await new Promise(r => setTimeout(r, 400));

    let ready = false;
    for (let i = 0; i < 60; i++) {
      const r = await send("Runtime.evaluate", { expression: "typeof window.setFrame === 'function'", returnByValue: true });
      if (r.result && r.result.value === true) { ready = true; break; }
      await new Promise(r => setTimeout(r, 150));
    }
    if (!ready) {
      throw new Error(`Worker ${workerId}: window.setFrame never became available on ${pageUrl}`);
    }

    const ext = opts.format === "jpeg" ? "jpg" : "png";
    for (const f of frameList) {
      await send("Runtime.evaluate", {
        expression: `Promise.resolve(window.setFrame(${f})).then(() => true)`,
        awaitPromise: true,
        returnByValue: true
      });
      const shotParams = opts.format === "jpeg" ? { format: "jpeg", quality: 96 } : { format: "png" };
      const { data } = await send("Page.captureScreenshot", shotParams);
      const fname = `frame_${String(f).padStart(4, "0")}.${ext}`;
      fs.writeFileSync(path.join(opts.out, fname), Buffer.from(data, "base64"));
    }

    ws.close();
  } finally {
    chrome.kill("SIGKILL");
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  const opts = parseArgs(process.argv);
  if (opts.help || !opts.html || !opts.out) {
    console.log("Usage: node render_parallel_cdp.mjs --html <file> --out <dir> [--width 1920 --height 1080 --workers 4 --query capture=1 --frames all|0,10,... --total 1920 --format png|jpeg]");
    process.exit(opts.help ? 0 : 1);
  }
  const chromeBin = findChrome();
  const absHtml = path.resolve(opts.html);
  const rootDir = path.dirname(absHtml);
  const server = await startStaticServer(rootDir);
  const port = server.address().port;
  const pageUrl = `http://127.0.0.1:${port}/${encodeURIComponent(path.basename(absHtml))}?${opts.query}`;
  fs.mkdirSync(opts.out, { recursive: true });

  const frameList = opts.frames === "all"
    ? Array.from({ length: opts.total }, (_, i) => i)
    : opts.frames.split(",").map(x => parseInt(x.trim(), 10)).filter(x => !Number.isNaN(x));

  const nWorkers = Math.min(opts.workers, frameList.length);
  const shards = Array.from({ length: nWorkers }, () => []);
  frameList.forEach((f, idx) => shards[idx % nWorkers].push(f));

  try {
    const t0 = Date.now();
    const basePort = 19400 + Math.floor(Math.random() * 400);
    await Promise.all(shards.map((sh, i) => runWorker(i, sh, opts, basePort, chromeBin, pageUrl)));
    const sec = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`Captured ${frameList.length} frames (${opts.width}x${opts.height}, ${nWorkers} workers) in ${sec}s -> ${opts.out}`);
  } finally {
    server.close();
  }
})();
