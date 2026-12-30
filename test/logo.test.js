"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("fs"),
  path = require("path");
const root = path.join(__dirname, "../build");

test("the logo is what the remote takes: PNG, 90 x 90, up to 16 KB, in the root of the archive", () => {
  const icon = JSON.parse(fs.readFileSync(path.join(root, "driver.json"), "utf8")).icon;
  assert.match(String(icon), /^custom:.+\.png$/);
  const b = fs.readFileSync(path.join(root, icon.replace("custom:", "")));
  assert.equal(b.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [90, 90]);
  assert.ok(b.length <= 16384);
});
