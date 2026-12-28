"use strict";
// The settings, and what each can be. The first one is the default.
const OPTIONS = {
  speed: ["3", "1", "2", "4", "5"], // of the pointer
  aim: ["normal", "light", "off"], // how much less a slow finger moves the pointer, for small targets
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
