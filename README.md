# LG TV Trackpad for the Unfolded Circle Remote 3

Turn the Remote 3's touchscreen into a **trackpad for your LG webOS TV's pointer** – the arrow you'd
normally wave around with the Magic Remote.

The integration talks to the TV over your network, the same way LG's phone app does: slide on the
remote's screen and the pointer moves, tap to click, use the strip on the right to scroll. Handy for
web browsers, app stores and the apps that are painful with a d-pad.

![LG TV Trackpad](docs/screenshot.png)

## Features

- **Three modes**, switched at the top right and remembered:
  - **Pointer** – slide to move the TV pointer, tap to click. The faster the finger, the further it goes; slowly it moves little, so
    small things are easier to hit, and a tap clicks where the pointer was even if your finger rolls. Tap *Pointer* again for its
    speed (1–5) and *Slow aiming* (normal, light or off).
  - **Swipe** – swipe for the arrow buttons (keep sliding or rest your finger to repeat), tap = OK,
    double tap = Back, long press = Menu. Like a Siri Remote or a Harmony gesture pad.
  - **Circle** – draw circles to scroll, like an iPod click wheel; clockwise scrolls down.
- **Hold CH+ or CH− and slide** to scroll in any mode (full-screen view); a short press scrolls a step.
- Subtle visuals: a glow under the finger, a fading trail, tap ripples, swipe arrows and the scroll ring.
- **Scroll strip** on the right edge.
- **Quick buttons** – Back, Home, OK, Menu.
- **Physical buttons** – in the full-screen view the d-pad and OK act as the TV's arrows and OK,
  and the volume keys keep working as in your activity.
- Connection status at the top; the pad turns red with "Reconnecting…" while it isn't connected, and
  reconnects within a second after the remote wakes up.
- Reconnects by itself while the trackpad is open, also after the TV was off, unplugged or lost its network.

## Requirements

- Unfolded Circle **Remote 3** with firmware that supports **web views** and custom integrations
  (tested on firmware 2.14 and 2.15 beta).
- An **LG webOS TV** on the same network (tested on a 2024 OLED, webOS 24). Give it a fixed IP address
  in your router.
- Network control allowed on the TV. It's on by default on most models; if pairing fails, look for
  **LG Connect Apps** or **TV On With Mobile** in the TV's settings.

## Installation

1. Download `uc-intg-lg-trackpad-x.y.z.tar.gz` from the
   [Releases](https://github.com/andysub/Unfolded-LG-trackpad/releases) page.
2. In the web configurator: **Integrations → Add new / Install custom** and upload the file.
3. Turn the TV on, start the integration's setup on the remote and enter the TV's IP address.
4. The TV asks whether to allow the connection – accept it with the TV's remote. The TV remembers it,
   so this only happens once.
5. Add the **TV Trackpad** entity it offers, and put a **web view** widget of it on a page of your TV
   activity (a full-height widget works best).

Already using Unfolded Circle's LG integration? That's fine – both can be connected at the same time;
the TV simply asks once for each.

### Updating

Firmware with in-place updates keeps your pairing:

```
curl -u web-configurator:<PIN> -F "file=@uc-intg-lg-trackpad-x.y.z.tar.gz" \
     "http://<remote-ip>/api/intg/install?update=true"
```

## How it works

```
finger on the web view ──WebSocket──▶ integration (on the remote) ──webOS SSAP──▶ TV pointer input socket
```

- The page runs inside the remote's web view and talks to the integration over a WebSocket on port
  10777. It only listens on the remote itself, and every request must carry a random cookie created
  at install.
- The integration pairs with the TV once (the TV's prompt) and stores the client key it hands out.
- It then asks the TV for its **pointer input socket** (`ssap://com.webos.service.networkinput/getPointerInputSocket`)
  and sends `move`, `click`, `scroll` and `button` messages over it – the same channel the LG ThinQ app uses.
- Movement is collected and sent once per screen frame, so fast swipes don't flood the TV.

## Limitations

- The screen is single-touch: no two-finger scroll or pinch – use the scroll strip.
- No click-and-drag (the TV's pointer socket only offers clicks).
- No text input: use the TV's on-screen keyboard, or your LG integration's text entry if it has one.
- The TV has to be on (or able to wake up over the network) for the trackpad to connect.

## Troubleshooting

- **The pad is red.** The page has lost its link to the integration (for example right after the remote
  woke up) or the TV isn't reachable – the status line says which. It reconnects by itself.
- **The cursor stays in a small box in the middle, but OK / Home still work.** This is a fault in LG's TV
  software, not in the trackpad: the TV accepts the moves but keeps pulling its pointer back to the centre,
  and the touchpad in LG's own ThinQ app can get stuck the same way. Seen on a G4;
  [C3 and C5 owners report it too](https://github.com/michalowskil/lovelace-touchpad-card/issues/7).
  - Unplug the TV for 30 seconds. Standby isn't enough. The fault can come back later.
  - With **Quick Start** turned off on the TV, turning it off for a moment is reported to be enough.
  - Not sure it's this? Try the touchpad in the ThinQ app. If that is stuck too, it's the TV; please
    report it to LG.
- **Diagnostics.** The integration offers a *TV Trackpad log* sensor (add it like any entity): pointer
  connection opens/closes with the TV's close code, page connections, and pointer distance per 10 s. It survives restarts.

## Development

```
npm install
npm run build     # makes the .tar.gz for the remote
npm install       # again: the build removes the tools the tests need
npm test          # needs Chrome, but no TV or remote
```

[CONTRIBUTING.md](CONTRIBUTING.md) says where things live, and [CHANGELOG.md](CHANGELOG.md) what changed.

## Credits

Built on the [Unfolded Circle integration API](https://github.com/unfoldedcircle/integration-node-library).
The webOS pairing follows the open-source clients [aiowebostv](https://github.com/home-assistant-libs/aiowebostv)
and [lgtv2](https://github.com/hobbyquaker/lgtv2). Not affiliated with LG Electronics or Unfolded Circle.
Licensed under the MIT licence.
