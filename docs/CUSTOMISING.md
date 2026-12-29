# Customising

The owner: "EVERYTHING should be adjustable and customisable, everything, without being overwhelming." Everything here is changed in the app, without a file or a restart. If something in this list needs code to change, it is not finished. How to offer this much without a wall of switches: `docs/UX.md` section 2.

## 1. Two layers

- **Defaults** for everyone, set by owner and admins under Settings, "Defaults for everyone".
- **Own settings** per person, on top. "Reset to default" exists for each group and for everything.

An admin can lock single settings ("Fixed" on the page of the defaults). They then count for everyone except owner and admins, and the server refuses a change. A locked setting is shown with the reason. Rights always win: nobody can make something visible that they may not see. The defaults may name apps, for example a pin for everyone; the server leaves out what a person may not see before it sends them.

## 2. What can be changed

| Area | What |
|---|---|
| Sidebar | Order by dragging, groups (create, name, icon, colour none), pin an app or a page directly to the rail, hide, show names beside the icons (rail 80px or 240px) |
| Apps | Own name, icon (Pixelarticons, uploaded picture or the app's logo), group, start page of the app, which tabs are visible and in which order, refresh interval |
| Home | Widgets: add, remove, move, resize, settings per widget. Several Home pages with tabs, for example "Lab" and "Media" |
| Lists | Visible columns, their order and width, sorting, saved filters. Saved per list |
| Look | Accent (eight and custom), background (none, included, own upload, change daily), strength of the background, density, size of the interface (90 to 125%) |
| Look, advanced | Corners (Hermes, sharper, rounder), heading font and text font (four bundled each), strength of cards and lines, grain on or off, motion on or off (always off if the computer asks for less), width of the content |
| Words | Names of apps, groups, pages and tags. The app's own texts can be overridden one by one under "Expert" |
| Behaviour | Language, start page, shortcuts (each can be changed), default time range of charts, clock 24h or 12h, first day of the week. The time range and the first day come with the first page that shows charts or a calendar: before that they would change nothing |
| Alerts | Per app and per kind: at once, after 5, 15 or 60 minutes, or never. Quiet hours. It decides what the bell and Home speak of; the page Alerts always lists everything |
| Quick actions | Any action the person may run can be put on Home or in the search as a favourite |

**The look cannot be broken.** Every look setting changes tokens, never single pages. Each combination is checked for contrast while it is chosen; what falls below 4.5:1 is corrected and the person is told. One click on "Hermes look" brings the default back. Light mode is not among the options (D13).

Presets, also for sharing: a look can be saved with a name, exported as a file and offered to everyone in the installation. What is offered stands beside a person's own looks and never replaces them. The file of a look changes nothing but the look when it is imported.

## 3. Editing

- The sidebar is dragged and right-clicked where it stands, and arranged completely under Settings, Sidebar.
- "Customise" on Home switches to edit mode. The page stays the same; handles, "Add" and "Remove" appear. "Done" saves, "Cancel" discards everything since the start.
- Everything that can be dragged can also be moved by keyboard: focus, space, arrow keys, space. Use `@dnd-kit/react`.
- Each save keeps the version before it. "Undo last change" works until the next one.
- "Export" and "Import" write and read all own settings as one JSON file, without credentials. An import is checked against the schema and shows what will change.

## 4. Widgets

A widget belongs to the app itself or to a connector. It is registered, not hard-coded:

```ts
export interface WidgetDefinition<Settings> {
  id: string                          // 'proxmox.node-load'
  title: MessageKey
  sizes: Array<{ w: 1 | 2 | 3 | 4; h: 1 | 2 | 3 }>   // in grid cells
  settings: z.ZodType<Settings>       // the form is built from this
  permission: string                  // hidden if the person lacks it
  component: React.LazyExoticComponent<...>
}
```

Grid: 4 columns inside the stage column, cells at least 112px high, gap 16px. A widget with more to say makes its row higher, it never scrolls inside. A widget is a normal card.

Every Home starts with (D18): Needs attention, Favourite apps, Server load, Running now, Recent activity. "Needs attention" can be moved but not removed while a problem exists.

Included from the start: the five above, single reading, chart, list of an app (for example Paperless inbox), quick actions, bookmark list, note. Not included: weather, quotes, stock prices, decorative clocks.

There can be several notes and bookmark lists (`note:k3f9`), each with a title of its own. They can be changed without "Customise". Bookmarks take only `http` and `https`; the server checks it. Chosen apps are saved as `app:<id>`, so that the server can take out of a default what a person may not see.

## 5. Settings are data

All of it is stored as one validated document per person (`preferences` table, `docs/ARCHITECTURE.md`), with a schema version and migrations. It holds only what somebody has chosen themselves, so that a new default reaches everybody who never chose. The document comes with the session, a copy stays in the browser for the first picture. A change shows at once, goes to the server, and reaches the person's other open pages without a reload; if the server refuses, it goes back. The width of the list panel stays on the device, because it depends on the screen. An unknown widget or app in a document is skipped and kept, never deleted, so that a disconnected app gets its place back.

## 6. Done when

- [x] A person arranges sidebar and Home, signs in on another computer and finds the same.
- [x] Everything works by keyboard alone (`tests/e2e/keyboard.spec.ts`).
- [x] An export from one installation can be imported into an empty one.
- [x] A guest cannot make a hidden app visible, neither in the UI nor by editing the imported file.
- [x] An empty Home, 40 widgets and 80 apps in the sidebar all look right.
