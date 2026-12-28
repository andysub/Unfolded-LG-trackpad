"use strict";
// TV Buttons: an entity with commands for the remote's own buttons and for icons on its pages. On a normal page the remote keeps
// its buttons to the activity, so the trackpad doesn't get them; these commands can be put on them instead.
const uc = require("@unfoldedcircle/integration-api");
const tv = require("./tv");
const page = require("./page");
const { evlog } = require("./log");
const { COMMANDS, PAGE, HELD_OK, perform } = require("./actions");

const pressed = {};
// held: the remote says the button is being kept down, and sends the command again every 150 ms
function press(name, held) {
  if (typeof name !== "string" || !COMMANDS.includes(name)) return false;
  const now = Date.now(),
    gap = now - (pressed[name] || 0);
  pressed[name] = now;
  if (!HELD_OK.has(name) && (held || (name === "KEYBOARD" && gap < 350))) return true;
  if (!held) evlog("button:", name);
  if (PAGE.includes(name)) page.button(name);
  else tv.awake().then(() => perform(tv, name));
  return true;
}
const entity = () =>
  new uc.Remote(
    "tv_buttons",
    { en: "TV Buttons" },
    {
      icon: "uc:button",
      features: [uc.RemoteFeatures.SendCmd],
      attributes: { [uc.RemoteAttributes.State]: uc.RemoteStates.On },
      simpleCommands: COMMANDS,
      cmdHandler: async (e, cmd, params) => {
        const p = params && typeof params === "object" ? params : {},
          l = cmd === "send_cmd" ? [p.command] : cmd === "send_cmd_sequence" && Array.isArray(p.sequence) ? p.sequence.slice(0, 20) : [];
        return l.length && l.every((c) => press(c, cmd === "send_cmd" && (p.press === true || p.repeat > 1)))
          ? uc.StatusCodes.Ok
          : uc.StatusCodes.BadRequest;
      },
    },
  );
module.exports = { entity };
