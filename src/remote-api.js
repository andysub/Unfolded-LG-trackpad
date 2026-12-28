"use strict";
// The remote's own REST API (the "Core API"), on the remote itself: reading activities and pages, building the trackpad page,
// and creating this integration's key with the web configurator PIN. Only used if the PIN was given in the setup.
const http = require("http");
const crypto = require("crypto");
const { cfg } = require("./config");
const { LOG } = require("./log");

const CORE_HOSTS = ["127.0.0.1", "localhost"]; // the Core API listens on port 80 on the remote
const CORE_PORT = Number(process.env.UC_CORE_PORT) || 80; // only the tests change this
const KEY_NAME = "LG TV Trackpad";
const agent = new http.Agent({ keepAlive: true, maxSockets: 2 });
// file: { name, type, data } is sent as a form upload instead of a JSON body.
function core(method, apiPath, { body, basicPin, host, file } = {}) {
  return new Promise((resolve, reject) => {
    const mark = "----tvtp" + crypto.randomBytes(8).toString("hex");
    const data = file
      ? Buffer.concat([
          Buffer.from(
            `--${mark}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
          ),
          file.data,
          Buffer.from(`\r\n--${mark}--\r\n`),
        ])
      : body === undefined
        ? null
        : Buffer.from(JSON.stringify(body));
    const headers = { Accept: "application/json" };
    if (data) {
      headers["Content-Type"] = file ? "multipart/form-data; boundary=" + mark : "application/json";
      headers["Content-Length"] = data.length;
    }
    if (basicPin) headers.Authorization = "Basic " + Buffer.from("web-configurator:" + basicPin).toString("base64");
    else if (cfg.api_key) headers.Authorization = "Bearer " + cfg.api_key;
    const req = http.request(
      { host: host || cfg.core_host || CORE_HOSTS[0], port: CORE_PORT, path: "/api" + apiPath, method, headers, agent, timeout: 4000 },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString();
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch (_) {}
          resolve({ status: res.statusCode, json, text });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("core API timeout")));
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function findCoreHost(pin) {
  let refused = false; // it answered, but not to this PIN
  for (const h of CORE_HOSTS) {
    try {
      const r = await core("GET", "/system", { basicPin: pin, host: h });
      if (r.status === 200) return { host: h };
      LOG(h, "->", r.status);
      refused = refused || r.status === 401 || r.status === 403;
    } catch (e) {
      LOG("core at", h, "unreachable:", e.message);
    }
  }
  return { host: null, refused };
}

async function createApiKey(pin) {
  const body = { name: KEY_NAME, scopes: ["admin"] };
  let r = await core("POST", "/auth/api_keys", { body, basicPin: pin });
  if (r.status === 401 || r.status === 403) throw new Error("PIN rejected");
  if (r.status !== 201) {
    // A key with this name already exists (e.g. after a reinstall): revoke it and try again.
    const list = await core("GET", "/auth/api_keys?limit=100", { basicPin: pin });
    const old = (list.json || []).find((k) => k.name === KEY_NAME);
    if (old) {
      await core("DELETE", "/auth/api_keys/" + encodeURIComponent(old.key_id), { basicPin: pin });
    }
    r = await core("POST", "/auth/api_keys", { body, basicPin: pin });
  }
  if (r.status !== 201 || !r.json?.api_key) throw new Error("API key not created (" + r.status + " " + r.text.slice(0, 120) + ")");
  return r.json.api_key;
}

const ok = (r) => r.status >= 200 && r.status < 300;
module.exports = { core, findCoreHost, createApiKey, ok };
