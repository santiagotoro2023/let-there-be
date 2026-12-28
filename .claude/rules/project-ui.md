---
paths:
  - "apps/web/**/*.{ts,tsx,css}"
---

# Files of the web interface

- The user-level rule for web files applies, except its phone width: there is no phone version yet. `DESIGN.md` wins over `house-ui`, `docs/COPY.md` wins over `human-copy`.
- How does Hermes do it? Look in `reference/hermes/` before you build a part.
- Colours, sizes, spacing and corners come from `styles/tokens.css`. No exception, because people can change them.
- Use the components in `src/ui/`. If one does not fit, extend it for everyone. No second button.
- Visible text comes from `src/i18n/`, English and German at the same time.
- A page is finished only after `let-there-be-check`.
