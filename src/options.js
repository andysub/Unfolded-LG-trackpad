"use strict";
// The settings, and what each can be. The first one is the default.
const OPTIONS = {
  theme: ["classic", "fire", "miami", "terminal"],
  effects: ["on", "off"],
  start: ["last", "pointer", "swipe", "circle"], // the mode the page starts in
  speed: ["3", "1", "2", "4", "5"], // of the pointer
  aim: ["normal", "light", "off"], // how much less a slow finger moves the pointer, for small targets
  scroll: ["normal", "reversed"],
  scrollspeed: ["3", "1", "2", "4", "5"],
  glide: ["off", "on"], // scrolling goes on after a flick
  strip: ["right", "left", "off"],
  kbpop: ["off", "on"], // the keyboard opens when the TV has a text field
  letters: ["us", "de", "ch", "fr", "es", "it", "se", "no", "dk"], // where they are on the keyboard
  kbflip: ["no", "yes"], // which way the remote is turned for it
};
// Whatever was saved, made into a complete and valid set.
function read(saved) {
  const o = {};
  for (const [k, all] of Object.entries(OPTIONS)) o[k] = saved && all.includes(saved[k]) ? saved[k] : all[0];
  return o;
}
// The set with one setting changed, or null if there is no such setting or choice.
const change = (opt, k, v) => (Object.hasOwn(OPTIONS, k) && OPTIONS[k].includes(v) ? { ...opt, [k]: v } : null);
module.exports = { OPTIONS, read, change };
