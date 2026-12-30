# Changelog

## 1.5.4

- **Fast strokes count in full.** The pointer stopped short when the finger was fast. Now it goes as far as the finger says, so it may feel quicker.
- **Circle mode scrolls smoothly,** like the strip. Until now it went in jumps. Slow circles work better too, and turning round no longer makes
  the page jump.
- **Three more icons** for your own row of buttons: subtitles, audio and info. Like the others, they follow the theme. They are on the remote
  once the setup has built a page, or you have changed the theme with one of our icons on a page.
- **A logo.**

## 1.5

- **Buttons with more behind them.** Hold a button, or press and slide, for your apps, your inputs, colour keys, playback, volume and speed.
- **Type on the TV** with a sideways keyboard. The *Type* button glows when the TV has a text field; if you like, the keyboard opens itself.
- **The setup can build the page** in one of your activities and fill the remote's buttons that do nothing yet.
- **TV Buttons:** a new entity with commands for the remote's own buttons and for icons. They work without the trackpad open.
- **Themes:** Fire, Miami and Terminal, besides Classic.
- **The log** keeps more: which buttons went to the TV, and whether it took what was typed (never what that was).
- **Settings** on the page: also scroll speed and direction, gliding, the side of the strip, and the mode it starts in.
- Fixed: a button pressed within a second after the TV was connected and had dropped the link again was lost.

## 1.4

- **Easier to hit small things, if you want:** with *Slow aiming* on light or normal, a slow finger moves the pointer less, so there is room
  to aim. Fast movement stays as it is. It starts off: hold *Pointer* to change it, or to pick one of five speeds.
- **A tap clicks where the pointer was.** Until now the pointer moved a little as the finger landed and rolled, and clicked there.
- Taps, and Menu by holding in Swipe, also work with a finger that trembles.
- The mode buttons are bigger.
- Fixed: a malformed message could stop the integration. It now also survives and logs anything unexpected.
- For people who want to work on the code: it is split into parts by what they do, there is a guide (`CONTRIBUTING.md`), and there are
  tests, against a stand-in for the TV, that run for every change.

## 1.3

- The pad turns red while it isn't connected, and comes back quickly after the remote wakes up. Reconnects by itself when the TV was off.
- Volume keys keep working in full screen. A log that survives restarts.

## 1.2

- Pointer, Swipe and Circle modes, scrolling with CH+ / CH−, and touch effects.

## 1.0

- First version.
