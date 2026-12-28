---
name: let-there-be-check
description: Full check of one page or component of Let There Be. Covers looks compared with the Hermes reference, feel, states, keyboard, words, accessibility. Use after building or changing any page and at the end of every phase.
argument-hint: <route, for example /machines/104>
---

# Check one page

Page: $ARGUMENTS

Look at real screenshots. Never judge from the code.

1. **Prepare.** Start `pnpm dev`. Open the matching image from `reference/INDEX.md`. Read `DESIGN.md` sections 2, 3, 6, 11 and `docs/UX.md` sections 1 and 2.
2. **Screenshots** with the Playwright browser, saved in `.review/`: 1024, 1440 and 1920 wide in English, 1440 in German, 1440 in each density, 1440 with accent yellow and with the brightest background. Open every one.
3. **Compare** with Hermes: frame, density, type sizes, text lining up with the title, amount of accent, calm. Measure distances with the browser, do not estimate. Write down each difference and whether it is intended.
4. **States.** All of `DESIGN.md` section 11 with the fake's error switch. `break-ui` for long names and many rows.
5. **Feel.** Do the page's main task as somebody new, then as somebody in a hurry with the keyboard only. Count clicks and waits. Answer the six questions of `docs/UX.md` section 3 from what you saw. Anything that made you stop is a defect.
6. **Looks generated?** Go through the banned list in `DESIGN.md` section 2 and the list in `house-ui`. For each hit: remove it, do not swap it for something else. Then ask which part of this page would be the same in any other app, and whether that part is right or lazy.
7. **Keyboard and reading.** Tab through everything, open and close each dialog, focus always visible. 200% zoom. Reduced motion.
8. **Words.** Each visible text against `docs/COPY.md` and `docs/NAMING.md`, both languages, read slowly. Load `human-copy` for anything new.
9. **Machine checks.** axe without violations, console empty, speed limits from `docs/UX.md` section 5, no request to another server.
10. **Rights.** Open the page as admin, member and guest.
11. **Fix and repeat** from step 2 until a full pass finds nothing.

Report as a short table: check, result, evidence (file name). List what you could not check. Never write "looks good" without the screenshot that shows it.
