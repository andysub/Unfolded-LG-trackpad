# Changelog

## 1.4

- **Easier to hit small things:** a slow finger now moves the pointer much less, so there is room to aim. Fast movement is as before. Tap
  *Pointer* again to change it (*Slow aiming*: normal, light or off) and to pick one of five speeds.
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
