<img src="art/icon.svg" width="72" align="right" alt="">

# LG TV Trackpad for the Unfolded Circle Remote 3

Turn the Remote 3's touchscreen into a **trackpad for your LG webOS TV's pointer** – the arrow you'd
normally wave around with the Magic Remote.

The integration talks to the TV over your network, the same way LG's phone app does: slide on the
remote's screen and the pointer moves, tap to click, use the strip on the right to scroll. Handy for
web browsers, app stores and the apps that are painful with a d-pad.

![LG TV Trackpad](docs/screenshot.png)

## Features

- **Three modes**, switched at the top and remembered:
  - **Pointer** – slide to move the TV pointer, tap to click. The faster the finger, the further it goes, and a tap clicks
    where the pointer was even if your finger rolls. Small things hard to hit? Hold *Pointer* and try *Slow aiming* on light or normal:
    then a slow finger moves it less.
  - **Swipe** – swipe for the arrow buttons (keep sliding or rest your finger to repeat), tap = OK,
    double tap = Back, long press = Menu. Like a Siri Remote or a Harmony gesture pad.
  - **Circle** – draw circles to scroll, like an iPod click wheel; clockwise scrolls down.
- **Buttons with more behind them.** Tap for what the button says. Hold it, or press and slide up, for the rest: your **apps**, your
  **inputs**, the colour and guide keys, playback and volume, speed and slow aiming.
- **Typing on the TV** with a sideways keyboard: *Type* opens it, and glows when the TV has a text field. It can also open by itself.
  Ten letter layouts.
- **Scroll strip**, on either side or off. Scrolling can glide on after a flick.
- **Four themes**: Classic, Fire, Miami, Terminal.
- **Builds its own page**: the setup can add a ready-made page to an activity and put the TV on the remote's buttons that do nothing yet.
- **TV Buttons**: 30-odd commands for the remote's own buttons and for icons on your pages. They also work without the trackpad open.
- Turns red with the reason while it isn't connected, and reconnects by itself: after the remote slept, or the TV was off.

![Themes](docs/themes.png)

![Keyboard](docs/keyboard.png)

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
3. Turn the TV on, start the integration's setup and enter the TV's IP address. The TV asks whether to allow the connection: accept it
   with the TV's remote. It remembers that, so this only happens once.
4. **To let it build the page**, also enter the web configurator's PIN. Pick an activity: it gets a new first page with the trackpad and
   four icons (keyboard, inputs, quick settings, mute), and, if you like, the TV on the buttons that do nothing there. Buttons that
   already do something, and your other pages, stay as they are.
5. **Or build it yourself:** leave the PIN empty, add the entities *TV Trackpad* and *TV Buttons*, and put a **web view** widget of TV
   Trackpad on a page, 4 wide and 11 high. Leave the bottom row free: that is where you swipe to the next page.

Updating from an older version? Run the setup again to get the page; the IP address can stay empty. If you built one yourself with a tall
row of buttons under the trackpad, that row gets slimmer and keeps your buttons.

Already using Unfolded Circle's LG integration? That's fine – both can be connected at the same time;
the TV simply asks once for each.

### Updating

Firmware with in-place updates keeps your pairing:

```
curl -u web-configurator:<PIN> -F "file=@uc-intg-lg-trackpad-x.y.z.tar.gz" \
     "http://<remote-ip>/api/intg/install?update=true"
```

## The remote's own buttons

On a normal page the remote keeps its buttons to the activity. Put commands of the entity **TV Buttons** on them:

| Commands | |
|---|---|
| `HOME` `BACK` `EXIT` `MENU` `INFO` `GUIDE` `LIST` | |
| `UP` `DOWN` `LEFT` `RIGHT` `ENTER` | the TV's arrows and OK |
| `CLICK` `SCROLL_UP` `SCROLL_DOWN` | the pointer |
| `PLAY` `PAUSE` `STOP` `REWIND` `FAST_FORWARD` | |
| `VOLUME_UP` `VOLUME_DOWN` `MUTE` `CHANNEL_UP` `CHANNEL_DOWN` | |
| `RED` `GREEN` `YELLOW` `BLUE` `SUBTITLES` | |
| `KEYBOARD` `INPUTS` `NEXT_MODE` | on the trackpad's page; if it was opened by the setup's PIN, they open it when it's closed |

If the web view is opened **full screen**, the arrows, OK and BACK work the TV without this, and holding CH and sliding scrolls.

## Settings

Hold *Type* → *Settings*: theme, touch effects, speeds, slow aiming, the mode it starts in, scrolling, and the keyboard. The icons of a
page built by the setup follow the theme; they are redrawn when you open the activity again.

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
- Typing goes to the TV's own keyboard service (`com.webos.service.ime`).
- **The PIN** is only used once, to create an API key for the remote, and isn't kept. The key is stored on the remote with the rest of
  the integration's settings, and used to build the page, open it and change its icons. To take it back, delete the key *LG TV Trackpad*
  in the web configurator. Without a PIN no key is created.

## Limitations

- The screen is single-touch: no two-finger scroll or pinch – use the scroll strip.
- No click-and-drag (the TV's pointer socket only offers clicks).
- Typing works where the TV would show its own keyboard. Apps that draw their own keyboard, such as Netflix and YouTube, ignore it: use
  the arrows there. The page says so when the TV reports no text field.
- The line above the keyboard shows what you typed, not what is in the TV's field.
- The TV doesn't say whether something is playing, so *Pause* and *Play* simply take turns.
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
- **Typing does nothing.** Select the text field on the TV first. If the page says the TV didn't take it, that app doesn't accept typing.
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
