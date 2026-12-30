"use strict";
// Draws icons/<theme>/*.png: icons in the colours of the themes, for the remote's own buttons under the trackpad.
//   CHROME=/path/to/chrome node art/page-icons.js        (needs npm ci)
// 90 x 90 with the drawing in the upper part, so that it clears the page dots in a row of 60 px. The remote cuts off empty edges:
// two nearly invisible corner pixels keep the size.
const path = require("path"),
  fs = require("fs"),
  { chromium } = require("playwright-core");
const ICONS = {
  keyboard:
    '<rect x="2" y="5.5" width="20" height="13" rx="2"/><path d="M6 9.5h.01M10 9.5h.01M14 9.5h.01M18 9.5h.01M6 12.5h.01M10 12.5h.01M14 12.5h.01M18 12.5h.01M8 15.5h8"/>',
  inputs: '<path d="M14 4h5a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20h-5"/><path d="M3.5 12H14M10.5 8l4 4-4 4"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  subs: '<rect x="2" y="4.5" width="20" height="15" rx="2"/><path d="M6 11.5h5M14 11.5h4M6 15.5h3M12 15.5h6"/>',
  audio: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.3 6.5a7.8 7.8 0 0 1 0 11"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11.5v5M12 7.8h.01"/>',
};
const COLOURS = { classic: "#d8dce6", fire: "#ff9d52", miami: "#ff7cc6", terminal: "#8dffb4" };
(async () => {
  const browser = await chromium.launch(
    process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : { channel: "chrome" },
  );
  const page = await browser.newPage({ viewport: { width: 90, height: 90 } });
  for (const [theme, colour] of Object.entries(COLOURS))
    for (const [name, drawing] of Object.entries(ICONS)) {
      const dir = path.join(__dirname, "..", "icons", theme);
      fs.mkdirSync(dir, { recursive: true });
      await page.setContent(`<style>body{margin:0}i{position:absolute;width:1px;height:1px;background:rgba(0,0,0,.02)}svg{position:absolute;left:15px;top:4px}</style><i style="left:0;top:0"></i><i style="right:0;bottom:0"></i>
      <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`);
      await page.screenshot({ path: path.join(dir, `tvtp-${theme}-${name}.png`), omitBackground: true });
    }
  await browser.close();
})();
