# Working on the LG TV Trackpad

Bug reports, ideas and pull requests are welcome.

## Run it

```
npm install
npm run build     # makes uc-intg-lg-trackpad-<version>.tar.gz, the file the remote installs
npm install       # again: the build removes the tools that the tests need
npm test          # needs Chrome (set CHROME=/path/to/chrome if it isn't found)
npm run lint      # names that don't exist, things that are never used
npm run format    # Prettier
```

You need neither a TV nor a remote for most work. The tests start the built integration against a stand-in for the TV
(`test/helpers.js`) and drive the real page in Chrome. What they can't tell is how it feels, so if you change gestures, say in the
pull request whether you tried it on a real remote and TV.

## Where things live

The integration (Node, runs on the remote):

| File | What it does |
|---|---|
| `src/driver.js` | Start-up and the entities |
| `src/setup.js`, `src/pages.js` | The setup, and the page it builds in an activity |
| `src/buttons.js`, `src/actions.js` | TV Buttons, and what each command does |
| `src/remote-api.js` | The remote's own API |
| `src/page.js` | Serves the page and takes what it sends |
| `src/tv.js` | The link to the TV: pairing, the pointer connection, keeping it alive |
| `src/options.js` | Every setting and its choices; the first choice is the default |
| `src/config.js`, `src/log.js` | What is saved, and the log |

The page (runs in the remote's web view):

| File | What it does |
|---|---|
| `src/public/index.html`, `style.css` | Markup and looks |
| `src/public/app/01-link.js` … `09-settings.js` | The script, in chapters. Each starts with a line saying what it is for |
| `src/page-script.js` | Joins the chapters into the one script the page loads |

## Things to know before changing something

- **The page's chapters share one scope.** They are joined in the order of their numbers and wrapped in one function. A new chapter is
  a new numbered file; no list to update. `npm run lint` checks the joined script.
- **The web view is WPE WebKit, 480 px wide.** Single touch, no vibration, no sound.
- **The TV re-centres its pointer for every new pointer connection,** so the connection is kept open as long as a page is.
- **The link to the TV is only kept up while a page is open.** The remote runs on a battery.

It is the sister of the [PC Trackpad](https://github.com/andysub/Unfolded-track-pad), and gestures should feel the same in both.

## Pull requests

- One subject per pull request, with a test for what changed.
- Add a line to `CHANGELOG.md`, in plain words, for anything a user would notice.
- No addresses, keys or names of real devices in code, tests, logs or pictures.
- `art/page-icons.js` draws the page icons in `icons/`.
- `art/icon.svg` is the logo. `lg-trackpad.png` is the same at 90 x 90, for the remote: change both.
- `driver.json` holds the version. A release is a tag `v<number>` on `main`; GitHub then builds and attaches the file.
