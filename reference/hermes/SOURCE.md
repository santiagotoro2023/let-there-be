# Hermes design source

Copied from https://github.com/NousResearch/hermes-agent, tag `v1.0.8`, commit `23d9d59566e36e5ac6c611ec73328ed4af73762c`, folder `apps/desktop`. This is the version visible in the owner's screenshots. Licence: MIT, © 2025 Nous Research, full text in `LICENSE`.

**This folder is for reading. Nothing in the app imports from it.** It is not part of any build.

| Folder | Original place | Use it to answer |
|---|---|---|
| `tokens/` | `src/app/redesign/tokens/` | Which colour, size, radius, duration? |
| `styles/` | `src/app/redesign/` | How is this part put together? Hover, pressed, selected, focus? |
| `components/` | `src/components/ui/` and `src/app/redesign/` | Structure and behaviour of one control |
| `HERMES-DESIGN.md` | `DESIGN.md` | Why is it that way? Read the section "Portal design language" |

## How to read it

- Hermes has an old look ("classic") and a new one ("portal"). The screenshots show **portal**. Only rules under `:root[data-shell='portal']` count. Where a `.tsx` file holds Tailwind classes, the portal CSS often overrides them: the CSS wins.
- Hermes has light and dark. Only dark counts here. Ignore every block with `:not(.dark)` or `-light` in its name.
- Phone rules (below 640px) and desktop window rules (title bar, HUD, traffic lights) do not count.

## What may be taken

Values, CSS and component structure may be adapted. The MIT licence allows it if its copyright notice stays with the copied parts. So:

1. A file of ours that contains adapted Hermes code starts with `/* Adapted from Hermes Agent v1.0.8 (MIT, © 2025 Nous Research). See THIRD-PARTY-LICENSES. */`
2. `THIRD-PARTY-LICENSES` in the repository root holds the full text of `LICENSE`.

## What may not be taken

The Hermes and Nous names, the winged logo, the avatars and the background pictures. The repository has no separate licence note for the pictures, and it does not say who made them or from what. The MIT licence also gives no right to a name or a logo. That is why no picture is in this folder. `DESIGN.md` section 9 says how to make our own in the same style.
