# Design

**The goal is a twin of Hermes 1.0.8.** The owner: "as immeasurably close to Hermes as you can get", with "background art like theirs". Someone who knows Hermes should believe that the same studio made this app.

Dark only. There is no light mode, no colour mode switch and no code that prepares one.

## 1. How to work out what something looks like

For every part of the interface, in this order:

1. **This file.** If it gives a value, use it.
2. **The Hermes source** in `reference/hermes/`. Read `SOURCE.md` there first. Find the same part and adapt it: same sizes, same colours, same states, same timing.
3. **The screenshots** in `reference/`. If source and screenshot differ, the screenshot wins, because that is what the owner likes.
4. **The nearest Hermes part**, if Hermes has nothing like it (a chart, a console, a diff). Build it only from tokens and components that already exist here. Note it in section 14.

Never invent a colour, a radius, a shadow or a size while a page is being built.

People can change part of the look themselves (`docs/CUSTOMISING.md`). That works only if pages use tokens and nothing else. This file describes the default, and the default must be perfect: most people never change it.

Adapt, do not paste. Hermes's CSS sits on top of an older design and is full of exceptions for it. Write clean CSS Modules that give the same result. Files with adapted code carry the notice from `reference/hermes/SOURCE.md`.

## 2. Exceptions from the `house-ui` skill

`house-ui` bans certain looks unless the brief asks for them. The brief is Hermes, so these are allowed, exactly as Hermes does them and nowhere else:

| Normally banned | Allowed here |
|---|---|
| Near-black page with one accent | The base look |
| Atmospheric background | One artwork behind the window (section 9) |
| See-through panels | Stage and cards are thin dark veils over the artwork, **without blur** |
| Logo in a rounded square | Service logos in 40px tiles |
| Fine noise | Only the still grain on rail and panel |
| Gradient | Only the selected card in the list panel and the thin line under the chat composer |

**Still banned:** gradient text, glows, blur and glass, uppercase or spaced-out labels above headings, pills as decoration, coloured left edges on cards, cards inside cards, two facts joined by a middle dot, emoji, sparkles, counting numbers, hover lift, fade-in on scroll, fake terminal or hacker decoration, charts that say nothing. Hermes itself writes "Default · This device" and uses mono text in its status bar for style; do not copy those two habits.

## 3. Colour

All colours live in `apps/web/src/styles/tokens.css`. A colour anywhere else fails the lint.

These values were calculated from the Hermes 1.0.8 source and compared with the screenshots. The card comes out as `#171630`, the screenshot shows `#17172f`.

### Surfaces

| Token | Value | Use |
|---|---|---|
| `--ground` | `#05050c` | Below the artwork, and the whole background when the artwork is off |
| `--stage` | `rgb(14 14 27 / 0.907)` | Frame and stage, over the artwork |
| `--panel` | `#151420` | List panel |
| `--card` | `rgb(27 27 57 / 0.665)` | Cards on the stage |
| `--composer` | `rgb(24 24 49 / 0.92)` | Chat composer. As measured in `reference/01` |
| `--elevated` | `#0d0d1e` | Dialogs, sheets, toasts. Never see-through |
| `--floating` | `#202033` | Menus, selects, tooltips. Never see-through |
| `--scrim` | `rgb(0 0 0 / 0.5)` | Behind dialogs and sheets |
| `--chip` | `rgb(18 18 45 / 0.696)` | Status bar entries |

### Ink steps

One colour, `#f2f2f2`, at fixed strengths. Nothing in between.

| Token | Strength | Use |
|---|---|---|
| `--ink` | 100% | Titles, labels, values, active icon |
| `--ink-2` | 70% | Descriptions, secondary cells |
| `--ink-3` | 64% | Times, placeholders, units |
| `--ink-4` | 60% | Resting rail icons. The lowest step for anything readable |
| `--fill-field` | 4% | Inputs, segmented control track |
| `--fill-control` | 5% | Secondary buttons, logo tiles |
| `--fill-hover` | 7% | Hovered row, hovered rail button |
| `--fill-control-hover` | 8% | Hovered secondary button, select, skeleton |
| `--fill-selected` | 10% | Active rail button, selected plain row, pressed button |
| `--line` | 10% | Hairlines, frame edge |
| `--line-control` | 18% | Button border |
| `--line-field` | 24% | Input and checkbox border |

`--line-field` is below 3:1, as in Hermes. The visible label and the fill identify a field. With `prefers-contrast: more` it becomes 60%, and `--ink-2`, `--ink-3` and `--ink-4` become 85%.

### Accent

Violet is the default, as in the owner's screenshots. Eight swatches plus a custom colour, in this order:

| Accent | `--accent` (fill) | `--on-accent` | `--accent-ink` (links, rings, counts) |
|---|---|---|---|
| Blue | `#0000f2` | `#f2f2f2` | `#8b8bff` |
| **Violet** | `#6d28d9` | `#f2f2f2` | `#b79cff` |
| Pink | `#b0124f` | `#f2f2f2` | `#ff80b0` |
| Red | `#c40d0d` | `#f2f2f2` | `#ff8080` |
| Orange | `#a33f00` | `#f2f2f2` | `#ff9a52` |
| Yellow | `#f2f200` | `#0b0b24` | `#f2f200` |
| Green | `#00f279` | `#0b0b24` | `#3fd68a` |
| Cyan | `#00f2f2` | `#0b0b24` | `#00f2f2` |
| Custom | the picked colour | whichever of `#f2f2f2` and `#0b0b24` has more contrast | the picked colour, made lighter in OKLCH until it reaches 4.5:1 on a hovered control over a white picture (`#2e2e3f`) |

Derived in CSS: `--accent-hover` is 88% accent with `--ink`. `--accent-card` is how strongly the selected card in the list panel is filled: 45% for violet, less for bright accents, so that its second line stays readable (`cardStrength` in `art/accent.ts`). A custom colour that carries neither light nor dark text at 4.5:1 moves to the nearest lightness that does, and the page says so. `--accent-selected` is the accent at 25% (active segment, selected choice). `--accent-notice` is the accent at 10%, with a border at 60%.

The navy of stage and cards stays navy with every accent. Only the artwork is tinted with it.

Where the accent may appear: the primary button, switches that are on, checked boxes, active segments, links, counts, focus rings, the selected card in the list panel, notices, the artwork. Nowhere else.

### Status

Colour never stands alone. A word is always beside it.

| Token | Value | Words |
|---|---|---|
| `--ok` | `#3fd68a` | Running, Online, Valid |
| `--warn` | `#f2c230` | Needs attention, Expires soon |
| `--bad` | `#ff7373` | Not reachable, Failed |
| `--idle` | `--ink-3` | Stopped, Off, Unknown |
| `--danger` | `#a22a20`, text `#ffffff` | Confirm button of a destructive dialog |

A VM that was stopped on purpose is idle, not red. Red means: something needs you.

## 4. Type

People can choose the size of the whole interface (90, 100, 110, 125%), the size of letters on top of it, and one of four fonts for titles and for texts. The table shows the default. Write every size in pixels: `followSize.ts` makes them follow at build time, `rem()` from `ui/` does it in code.

Fonts come bundled from Fontsource (SIL Open Font License). Never from a font server.

| Role | Font | Size / line | Weight | Tracking |
|---|---|---|---|---|
| Page title (one `h1`) | Oswald | 40 / 48 | 400 | -1px |
| Panel title | Oswald | 30 / 36 | 400 | -1px |
| Dialog title | Oswald | 28 / 34 | 400 | -1px |
| Reading (a number on Home or an overview) | Oswald | 28 / 32, tabular | 400 | -0.5px |
| Section title | Mona Sans | 14 / 20 | 600 | 0 |
| Row title, button, tab | Mona Sans | 14 / 20 | 600 | 0.01em |
| Body, description | Mona Sans | 14 / 20 | 500 | 0 |
| Small: times, units, table header, chips | Mona Sans | 12 / 17 | 500 | 0.01em |
| Chat and long text | Mona Sans | 15 / 24 | 500 | 0 |
| Code | JetBrains Mono | 13 / 20 | 400 | 0 |

- Oswald only for the first four roles.
- JetBrains Mono only for what a machine reads: configuration, logs, paths, IDs, addresses, key hints. Without its ligatures: every sign looks like the one somebody has to type.
- Sentence case. No uppercase except acronyms and key hints (`ALT`).
- Numbers in tables: tabular figures, right-aligned, unit in the header or in `--ink-3` after the number.
- Lines of long text are at most 72 characters wide.

## 5. Space, corners, shadows

- Steps: 4, 8, 12, 16, 24, 32, 48, 64.

| Corner | Where |
|---|---|
| 2px | Active segment, key hints, tags |
| 3px | Buttons, inputs, checkboxes, menu rows |
| 8px | Menus, tooltips, rail buttons, thumbnails |
| 12px | Logo tiles, dialogs, sheets, composer, selected card in the list panel |
| 15px | The frame |
| 16px | Cards on the stage |
| round | Status dots, radio buttons, switches, avatars |

- Heights: buttons and inputs 36, buttons in a dialog's footer 44, small buttons in rows 28, icon buttons 32, rail buttons 40, tabs 32, menu rows 32.
- Shadows only on floating things: `0 8px 24px rgb(0 0 0 / 0.5)`. The frame has `0 -4px 30px rgb(0 0 0 / 0.2)` and a highlight along its upper edge, `inset 0 1px 2px rgb(255 255 255 / 0.05)`.

### Density

As in Hermes, three steps, chosen in Settings, saved per user:

| | Default | Compact | Extra compact |
|---|---|---|---|
| Card row with description | 64 | 52 | 44, description moves behind the title |
| Table row | 44 | 36 | 32 |
| List panel row | 56, two lines | 40, one line | 32, one line |

## 6. The window

```
artwork fills the whole window
+------+-----------------------------------------------+ 6
| rail | frame: 15px corners, hairline, veil           |
|  80  | +-------------+-----------------------------+ | 6
|      | | list panel  | stage                       | |
|      | | 340         |  column: 980 wide, centred  | |
|      | |             |                             | |
|      | +-------------+-----------------------------+ |
+------+-----------------------------------------------+
| status bar, 20 high, on the artwork                  |
+------------------------------------------------------+
```

- **Rail.** 80px, directly on the artwork, no edge. Logo at the top, 36 × 36 (Hermes: 20 × 28; the owner found the hand hard to recognise at 28px), 18px from the top. Buttons 40 × 40, icons 20px, 8px apart, first button 64px from the top (79px in the source is for the desktop window with its traffic lights; the screenshots show the browser). Resting icon `--ink-4`, hover `--fill-hover`, active `--fill-selected` with `--ink`. Name and shortcut in a tooltip after 400ms. Helper, Alerts, Help and Settings at the bottom.
- **Frame.** One rounded rectangle, 6px from the top and right edge of the window, ending above the status bar. List panel and stage share it, with one hairline between them.
- **List panel.** 340px, can be dragged from 260 to 480, can be hidden with `Ctrl B`. Panel title 30px from the top and left edge, up to two icon buttons beside it (30px, icon 16px, filled, no border). Entries are 59px high, with a 32px picture. Then the panel's main action as a full-width button with its key hint. Then the list, which scrolls on its own.
- **Stage.** The line box of the page title starts 45px from the top, so that its letters start where they do in the screenshots. Column 980px. Window from 1440px: 1152px. From 1760px: 1280px. Settings pages are narrower: the text is 592px wide, from 1440px 784px, from 1760px 880px (Hermes counts the card, 640, 832 and 928). Chats 960px. Tables with many columns may use the whole stage, minus 48px per side.
- **Page header.** Title, one line of description in `--ink-2`, buttons at the top right on the title's line. 24px below: tabs, search or the first section (32px on the settings overview). Sections are 36px apart (40px on the settings overview, 16px on settings pages that change things themselves), and 51px below a tab bar.
- **Status bar.** 20px high, 8px below the frame and 12px above the window's edge, entries as small chips on the right: running tasks, tunnel or reach ("Home network"), app version. Each opens something useful. Left: "No connection to the server" when that is the case. Nothing without a function.

### Cards line up with the title

This is the detail that makes Hermes look considered. A card is 24px wider than the column on both sides, and its padding is 24px. So the text inside a card starts exactly below the page title. Card padding above and below is 8px. Rows are separated by a hairline as wide as the text, not above the first and not below the last.

### Widths

Desktop only for now. Fully supported from 1024px. The owner wants no phone version **yet**, so:

- 1024 to 1279px: the list panel opens over the stage, and closes when a page is chosen in it.
- Below 1024px the layout may scroll sideways as a whole. No phone layout, no phone tests.
- Do nothing that makes a phone version hard later: relative units for text, no actions that only exist on hover, no fixed heights around text, layout only in the shell components.

## 7. Components

Build each once in `apps/web/src/ui/`, on Base UI for behaviour, with CSS Modules and tokens for looks. Pages contain layout only. The gallery at `/dev/gallery` (development builds only) shows every component in every state: rest, hover, pressed, focus, disabled, busy, error.

| Component | Hermes source | Rules |
|---|---|---|
| Button | `button.tsx`, `portal-controls.css` | Primary (accent), secondary (`--fill-control`, border `--line-control`), quiet, danger (only inside confirmations). At most one primary per page or dialog. Busy keeps the width and shows a spinner over the hidden label. Icon left with 12px padding, otherwise 16px |
| IconButton | same | 32 × 32, icon 20px, accessible name and tooltip |
| TextField, NumberField, Textarea | `input.tsx`, `field.tsx` | Label above, always visible. Help below. An error replaces the help and says what to do |
| Select, Combobox, Menu | `select.tsx`, `dropdown-menu.tsx`, `portal-floating.css` | `--floating`, separators between groups, destructive entry last in `--bad` |
| SearchField | `search-field.tsx` | Icon left, key hint `/` right, clear button when filled. Filters 150ms after typing |
| Switch | `switch.tsx` | Takes effect at once. If something must be saved first, use a checkbox |
| Segmented | `segmented-control.tsx` | 2 to 4 options. Track `--fill-field`, active `--accent-selected` with a border in `--accent-ink` |
| Tabs | `tabs.tsx` | Text with a count in `--ink-3`. Active: 2px underline in `--ink` |
| Swatches | `accent-swatch.tsx`, `reference/05` | 36px with a dark rim, chosen: ring in `--accent-ink`. The last one opens any colour |
| PictureStrip | `reference/05` | Pictures 135 × 199, 20px apart, scrolls sideways |
| ChoiceTile | `accent-swatch.tsx`, `reference/05` | Preview 92 × 60 with a name below. Selected: border and ring in `--accent-ink` |
| Card, Section | `page-section.tsx`, `page-section.css` | Section title with optional count or button above the card, 12px gap. Never a card in a card |
| Row | `row-button.tsx`, `portal-pages.css` | 63px high, or 65px if it holds a control. Description 12px if the row opens something, otherwise 14px. Icon (16px) or 40px logo tile left (50px in directories), title and description, value, button or chevron right |
| DirectoryCard | `connector-card.tsx`, `reference/03` | Two columns in one card. Unlike Hermes, a description may take two lines: for somebody new it is the only explanation |
| PanelCard | `portal-shell.css`, `reference/01` | Selected item in the list panel: 12px corners, border in `--accent-ink` at 60%, soft fill from the accent at 45% to 20% |
| Table | none | Header in Small, sort by clicking, a button at the end of the header for the columns (which, order, width), the edge of a column can be dragged, row menu at the end, selection column only if there are bulk actions, first column stays when scrolling sideways |
| Status | `status-label.tsx` | 8px dot and a word. The filled label only on detail pages |
| Meter | `progress.tsx` | 4px. `--ink-2` on `--fill-selected`. `--warn` from 80%, `--bad` from 95%. The number stands beside it. Where it turns yellow, a line below says what that means and what to do |
| Chart | none | uPlot. One or two lines, 1.5px, no fill. Units on the axis, a value on hover, a visible gap where data is missing |
| Dialog | `dialog.tsx`, `confirm-dialog.tsx` | 480px, or 760px with a diff. The title asks the question. Confirm button last |
| Sheet | `sheet.tsx` | From the right, 480px, for creating and editing |
| Toast | `action-status.tsx` | Bottom right, at most three. Beside an open sheet, never over its buttons. Success leaves after 5 seconds, errors stay. Undo only where it really undoes |
| Notice | `alert.tsx`, `reference/04` | `--accent-notice` card, title, one sentence, up to two buttons. One per page |
| EmptyState | `empty-state.tsx`, `reference/06` | Normal card, one title, one sentence, one button |
| Skeleton | `skeleton.tsx` | Still bars in the shape of the content. Only after 200ms |
| KeyHint | `kbd.tsx` | JetBrains Mono 11px on `--fill-control-hover` |
| Composer | `portal-composer.css` | Chat input as in `reference/01`. The whole composer shows the focus: border in `--accent-ink`, the line below it at full strength |
| CodeEditor | none | CodeMirror 6, line numbers, errors marked on their line |
| LogView | none | Virtual list. Follows new lines, stops when you scroll up, then offers "Jump to newest" |
| WidgetGrid | none | Home. Section 4 of `docs/CUSTOMISING.md` |

## 8. Icons and logo

- Interface icons: **Pixelarticons** 2.4.2 (MIT), the set Hermes uses. 20px, or 16px inside buttons, menus and rows. No second set. A missing icon is drawn on the same 24-unit grid.
- Icons use `currentColor` and always have a word beside them, a tooltip or an accessible name.
- **App logos:** the app's own sign, redrawn on 16 × 16 pixels in one colour, `--ink`, so that all apps look like one family and like the Pixelarticons beside them (D65). A second, dimmer tone (45%) only where the original needs two. 32px in tiles of 40 and 50px, so one pixel of the drawing is two on the screen; 24px in Compact, 16px in Extra compact. The drawings are text files in `scripts/artwork/apps/<id>.txt`; `node scripts/artwork/apps.mjs` makes `packages/catalogue/logos/<id>.svg` and shows all of them. Every new app gets one, a test asks for it. The first letter in Oswald stays for web apps that somebody adds by address. An app's owner-chosen icon comes from Pixelarticons or an uploaded picture.
- App logo: **the hand that gives the light**, after the gesture in Michelangelo's *Creation of Adam*: a hand from the right, the index finger stretched, a point of light in front of it. The owner's idea of 29.12.2026 (D60). Our own drawing, square, `--on-accent` on `--accent`. 36px in the rail, 32px beside the word mark, never below 24px. Smaller, as in the browser tab, the version with two fingers (`hand-small`). The gaps between the fingers are part of the drawing: they must stay visible at the smallest size. Nothing else is added: no glow, no gradient, no sparkle.
- Word mark: "Let There Be" in Oswald 400, tracking -1px, on one line. Beside the logo on sign-in, wizard and About, nowhere else.

## 9. Artwork

Hermes shows single figures and places, almost black, lit by one hard light, in one colour, with soft grain: a walking figure, a rose window, a knight between columns, an angel, a sword. Ours has the same subjects, light and mood, but every picture is our own version made from public-domain photographs.

**Source.** Photographs of sculpture, armour and architecture that a museum has released under CC0. Good source: The Metropolitan Museum's Open Access collection, with the API described at `https://metmuseum.github.io/`. Take only objects where the API says `isPublicDomain: true`. The Cleveland Museum of Art works as well (`https://openaccess-api.clevelandart.org/`, only objects with `share_license_status: CC0`), and all pictures so far are from there. Ask both slowly, a few requests at a time: the Metropolitan blocks bursts. For each picture write object number, title, address and licence into `docs/THIRD-PARTY.md`. Never use a picture from an image search, and never a Hermes picture, not even as a starting point.

**Making them.** `scripts/artwork/` holds a script (sharp) that rebuilds every picture from the originals:

1. Crop so that the subject stands in the right half or the centre, with calm dark space on the left, where the panel is.
2. Greyscale. Darken until at least 70% of the picture is nearly black and only the lit edges remain. Remove a museum's backdrop with a soft mask.
3. Add one soft light from above or behind, then fine grain (2%).
4. Save greyscale as WebP, 2560 × 1440, under 250 KB, plus a 210 × 310 thumbnail.

**Colour at runtime.** The pictures stay greyscale. A canvas maps their brightness to a ramp: the accent at 14%, at 20%, at half brightness, the accent itself, then almost white. The dark end is a tone of the accent and not black, because the screenshots show `#0c021b` there. Changing the accent recolours every picture at once.

**The floor.** What leaves a picture at the bottom sinks into the dark first (`sinks` in `sources.json`). Otherwise it stands as a bright block behind the status bar.

**Showing it.** Fixed behind the whole window at 80% strength. Clearly visible around the rail and status bar, faint behind the stage because of the veil. Text contrast holds even over a white picture (body text at least 6:1), so the veil strengths in section 3 must not be lowered. The rail and the status bar have no veil. There the canvas holds back a picture that is too bright, so that a white upload does not swallow the icons (`brightestBehindRail` in `art/ramp.ts`). Our own pictures are dark there and are not changed by it.

**Our own thread:** the light itself. In every picture it comes in from one side as if it had just been switched on. That fits the name and sets our pictures apart from Hermes's without a word about it.

**Set.** At least eight: a standing figure, a winged figure, a rose window, a row of columns, a helmet or armour, a hand, a sword or spear, a ship or horse. If one looks like clip art or a stock photo next to `reference/05`, throw it away and make another. A gradient or an abstract pattern is not a substitute for a picture.

**Choice.** Settings, as in `reference/05`: "No background", all pictures, own uploads, and "Change daily". The sign-in page shows the owner's default.

The grain on rail and panel is a 128px still tile, made by `scripts/artwork/grain.mjs`. The logo is in `scripts/artwork/logos/`: `hand` and `hand-small`. `node scripts/artwork/logos.mjs` shows them.

## 10. Motion

| | Time |
|---|---|
| Hover in | at once |
| Hover out, menu, tooltip | 120ms |
| Tab underline, switch | 150ms |
| Dialog, sheet, toast | 180ms, opacity and 8px of movement |
| Panel opening or closing | 240ms |

Easing `cubic-bezier(0.2, 0.8, 0.2, 1)`. Pages change at once. Numbers, status and log lines do not animate. One exception, once per installation: the light at the end of the wizard (`docs/FIRST-RUN.md` section 1). With `prefers-reduced-motion: reduce` nothing moves.

## 11. States every page must have

1. Loading for the first time.
2. Loaded.
3. Empty because nothing exists yet.
4. Empty because a filter matches nothing. Offers "Clear filters".
5. Service not reachable: last known data with its time, dimmed, a notice with the reason and "Try again", actions disabled.
6. Credential rejected: says so and links to the app's connection settings.
7. Not allowed by the service: names the missing permission.
8. Not allowed by this app: the action is not shown. A page opened directly says who can grant the right.
9. An action running, and one that failed.
10. Very long names, hundreds of rows, zero, one and missing values. Use `break-ui`.

## 12. Accessibility

WCAG 2.2 AA, with the one exception noted for `--line-field`. Everything works by keyboard. Focus ring: 2px `--accent-ink`, 1px away, never removed. Focus moves into dialogs and back, and to the nearest thing if what had it is gone (`app/keepFocus.ts`). Important live changes go to a polite live region, at most one every five seconds. `lang` follows the chosen language.

Shortcuts: `Ctrl K` search, `Ctrl J` helper, `/` search on the page, `Ctrl B` list panel, `g` then a letter for a section, `?` list of shortcuts, `Esc` closes. Single-letter shortcuts are off while typing and can be switched off. Every one can be given other keys, also a place in the sidebar that has none (`app/keys.ts`); keys given to something new no longer do the old thing.

## 13. Check before a page counts as done

Use the `let-there-be-check` skill. In short: real screenshots at 1024, 1440 and 1920 beside the matching reference; text in cards lines up with the title; every use of the accent is on the list in section 3; all states of section 11; keyboard only; 200% zoom; no banned look; every word in both languages against `docs/COPY.md`.

## 14. Parts that Hermes does not have

Record here what was built without a Hermes model, in one line each: what, built from which tokens, why.

- **Table.** Fills a card from edge to edge. Header in Small, `--ink-3`. Hover `--fill-hover`, chosen rows `--accent-selected`. The whole row is a link, the menu and the checkbox lie above it.
- **Chart.** Neutral, because the accent means action and the status colours mean a state: first line `--ink`, second line `--ink-3` and dashed. The values stand above the plot and serve as legend. Arrow keys move along the line.
- **CodeEditor.** Looks like a text field. Syntax is shown by weight and lightness, for the same reason as in the chart. An error is a `--bad` dot at the line number and a wavy line.
- **LogView.** On `--ground` with a hairline, code font.
- **Console.** A screen or a terminal on `--ground` with a hairline, as high as the window allows, with the ring of a field while keys go there. The eight colours that programs expect are `--terminal-*` in `tokens.css`, the only place where colours mean nothing of ours. A line below says how to leave it by keyboard.
- **WidgetGrid.** Widgets are cards. While editing, a dashed border in `--line-field`. Everything that dragging does is also in the widget's menu.
- **Diff.** Code font on `--ground` with a hairline, like LogView. Lines in `--added` and `--removed`, which are 14% of `--ok` and `--bad`. A plus or minus stands at each changed line, so colour is never alone.
- **Countdown.** A 56px bar in `--floating` over every page, with a line in `--warn` that gets shorter. Nothing covers it, and it pushes the page down instead of lying on it.
- **Helper.** 380px on `--panel` at the right of the frame. Below 1440px it lies over the page. What it proposes stands in the box of an accent notice.
- **DateField.** Written and read in the format of the chosen language, day first. Only the calendar comes from the browser, because its own field follows the language of the browser.
- **Sign-in and wizard.** One card in `--stage` over the picture, 560px, from a fixed line so that the title stays where it is from step to step. It stands on the left, so that the figure in the picture is free. Answers are large rows with the look of a chosen card.
- **Search.** The dialog of Hermes at 640px, 96px from the top. Its field carries no focus ring, because it is the only one and always has the focus.
- **Tour.** The page dimmed with `--scrim`, the target cut out with a ring in `--accent-ink`, a 320px card in `--floating` beside it.
- **Document.** A page in `--paper` keeps its white in every appearance, as a scan is what it is.
