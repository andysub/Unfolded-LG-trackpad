"use strict";
// What is saved: the TV, its key, the page's cookie and the settings. cfg is one object that everything shares.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const options = require("./options");

const cfg = { tv_ip: "", client_key: "", page_token: "", api_key: "", core_host: "", opt: {} };
let dir = () => ".";
const file = () => path.join(dir(), "tv_trackpad.json");
function load(where) {
  dir = where;
  try {
    Object.assign(cfg, JSON.parse(fs.readFileSync(file(), "utf8")));
  } catch (_) {}
  cfg.opt = options.read(cfg.opt);
  if (!cfg.page_token) {
    cfg.page_token = crypto.randomBytes(18).toString("hex");
    save();
  }
}
function save() {
  try {
    fs.writeFileSync(file(), JSON.stringify(cfg));
  } catch (e) {
    console.log("settings not saved:", e.message);
  }
}
module.exports = { cfg, load, save, dir: () => dir() };
