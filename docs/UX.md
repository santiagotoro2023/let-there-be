# How it must feel

The owner: "UX and UI need to be forefront. I need this to feel good to use and I will not compromise on that." And: "Everything adjustable without being overwhelming." `DESIGN.md` says how it looks. This file says how it behaves. If a rule here costs more work, it is done anyway.

## 1. Ten rules

1. **The next step is always visible.** Each page has one obvious main action. Nobody has to know a word like "reverse proxy" to get further.
2. **Good without settings.** Every setting has a default that suits most people. Nothing has to be configured before something can be used.
3. **Simple first, everything reachable.** Each page shows what is needed daily. The rest sits one click deeper under "Advanced", always in the same place, always complete. A search inside Settings finds everything, also the advanced.
4. **Say it in plain words, then exactly.** "Photos is not reachable." Below, for those who want it: `connect ECONNREFUSED 10.0.0.12:2283`.
5. **It answers at once.** A click shows a reaction within 100 ms. Pages known already open from memory and refresh quietly. Nothing jumps when data arrives.
6. **Long things run without you.** Every task goes on when the page closes, shows honest progress, and can be found again in the status bar.
7. **Mistakes are cheap.** Undo where possible. Where it is not, the dialog says exactly what will be lost.
8. **It remembers.** Last tab, filter, scroll position, panel width, open sections. Coming back never starts from zero.
9. **Keyboard and mouse are equal.** Every action is in the search (`Ctrl K`) with its shortcut beside it, so people learn shortcuts by using it.
10. **One way to do each thing.** The same action is in the same place in every app. What is learned in Paperless works in Jellyfin.

## 2. "Everything adjustable" without a wall of switches

- **Change it where you see it.** Right-click or the "Customise" button on the thing itself: a column in the table, an entry in the sidebar, a widget. Settings pages are the second way, not the first.
- **Live preview.** Appearance changes apply while you choose. "Cancel" restores.
- **Three depths:** looks and order (everyone), behaviour (under "Advanced"), raw values (under "Expert", only for admins: environment variables of an app, NGINX text, the JSON of a layout).
- **Every changed setting is marked** with a small dot, and one click brings the default back. "Show only changed settings" lists what makes this installation special.
- **Presets** for people who do not want to choose: three complete looks (accent, background, density, Home layout).

## 3. Before a page is built

Write six lines at the top of its story in `docs/ux/<page>.md`:

1. Who opens this page, and why now?
2. What do they want to know first?
3. What do they do most often? How many clicks today, how many could it be?
4. What can go wrong, and how do they get out?
5. What does somebody see who has never used such an app?
6. What would annoy somebody who uses it fifty times a day?

Then design the page from the answers. A page whose answers are the same as another page's should probably be that page.

## 4. The walk

At the end of each phase, use the app as three people would, in the real browser, from sign-in to done, without knowing the code. Write down every hesitation, wait, extra click and unclear word. Fix them all before the phase counts as done.

- **Somebody new:** has never used Docker. Wants photos off the phone and films on the TV.
- **The owner:** knows it all. Wants to be fast, keyboard first, wants the log.
- **A family member:** guest account. Wants one film and one file. Must never see a word about servers.

Measure for each walk: steps, seconds, places where you had to think. Keep the numbers in `docs/STATUS.md`, so that they can only get better.

## 5. Speed limits

Measured with a script, not felt:

| What | At most |
|---|---|
| First useful content after opening | 1 s in the home network |
| Page change, data known | 100 ms |
| Page change, data new | 400 ms until the first content |
| Typing in search until first results | 150 ms for pages and actions |
| Scrolling 5,000 rows | no dropped frames on an office PC |
| Click to visible reaction | 100 ms, always |

## 6. What must never happen (D47)

The owner left this to us. These are the usual reasons why people give up on a homelab interface:

- Losing data, or not being sure whether it was lost.
- An update that breaks something at night without a way back.
- Being locked out by the app itself.
- An error without a next step.
- A page that looks finished but whose button does nothing.
- Having to open the original interface for an everyday thing.
- Settings that forget themselves.
- Having to read a manual to install an app.
- Noise: alerts nobody needs, badges that never go away.
- A page that looks like it belongs to another product.
