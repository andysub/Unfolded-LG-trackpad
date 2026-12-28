"use strict";
// The page's script is written in chapters (public/app/01-link.js ...) that share one scope. They are joined here, in the order
// of their numbers, into the one script the page loads. "node src/page-script.js <file>" writes it out, for the code check.
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "public", "app");
const script =
  '"use strict";\n(() => {\n' +
  fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith(".js"))
    .sort()
    .map((f) => "// ---- " + f + "\n" + fs.readFileSync(path.join(DIR, f), "utf8"))
    .join("\n") +
  "\n})();\n";

module.exports = script;
if (require.main === module && process.argv[2]) {
  fs.mkdirSync(path.dirname(process.argv[2]), { recursive: true });
  fs.writeFileSync(process.argv[2], script);
}
