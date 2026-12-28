"use strict";
// What a button can do on the TV: the name of a key the TV knows, or one of the functions of tv.js.
const KEYS = {
  // our name: the TV's
  UP: "UP",
  DOWN: "DOWN",
  LEFT: "LEFT",
  RIGHT: "RIGHT",
  ENTER: "ENTER",
  BACK: "BACK",
  HOME: "HOME",
  EXIT: "EXIT",
  MENU: "MENU",
  INFO: "INFO",
  GUIDE: "GUIDE",
  LIST: "LIST",
  SUBTITLES: "CC",
  RED: "RED",
  GREEN: "GREEN",
  YELLOW: "YELLOW",
  BLUE: "BLUE",
  PLAY: "PLAY",
  PAUSE: "PAUSE",
  STOP: "STOP",
  REWIND: "REWIND",
  FAST_FORWARD: "FASTFORWARD",
  VOLUME_UP: "VOLUMEUP",
  VOLUME_DOWN: "VOLUMEDOWN",
  MUTE: "MUTE",
  CHANNEL_UP: "CHANNELUP",
  CHANNEL_DOWN: "CHANNELDOWN",
};
const NOTCH = 120; // px of one step with SCROLL_UP and SCROLL_DOWN
const DOES = {
  CLICK: (tv) => tv.click(true),
  SCROLL_UP: (tv) => tv.scroll(0, NOTCH),
  SCROLL_DOWN: (tv) => tv.scroll(0, -NOTCH),
};
// These need the page: it knows whether its keyboard is open, and which mode it is in.
const PAGE = ["KEYBOARD", "INPUTS", "NEXT_MODE"];
const COMMANDS = [...PAGE, ...Object.keys(DOES), ...Object.keys(KEYS)];
// While a button is held, the remote repeats its command. Only these should go on.
const HELD_OK = new Set(
  "UP DOWN LEFT RIGHT VOLUME_UP VOLUME_DOWN CHANNEL_UP CHANNEL_DOWN REWIND FAST_FORWARD SCROLL_UP SCROLL_DOWN".split(" "),
);
// Does a command on the TV. False if it isn't one, or needs the page.
function perform(tv, name) {
  if (typeof name !== "string") return false;
  if (Object.hasOwn(DOES, name)) DOES[name](tv);
  else if (Object.hasOwn(KEYS, name)) tv.button(KEYS[name]);
  else return false;
  return true;
}
module.exports = { COMMANDS, PAGE, HELD_OK, perform };
