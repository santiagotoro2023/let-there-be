# The first run: wizard and tour

The owner: "I also want like a wizard when it's first set up to guide people through setting up their first account and app, and like a tutorial on screen that shows them where what is, that has an option to be skipped."

## 1. The wizard

Goal: from the first visit to **a working first app** in 15 minutes, of which the person is needed for about 5.

Form: one centred column of 560px over the artwork, no rail, no panel. At the top a quiet line with the steps, the finished ones clickable. "Back" always works and loses nothing. "Skip for now" wherever the table allows it. Everything is saved after each step, so that a closed browser continues where it was. `Enter` goes on. Every step has one question as its title and one sentence why.

| Step | Title | Content | Skip |
|---|---|---|---|
| 1 | "Which language?" | English (default) and German as two large choices. Then the setup code from the installation, with one sentence where to find it | no |
| 2 | "Who are you?" | Name, password with an honest meter that says what would make it better | no |
| 3 | "How do you want to prove it's you?" | Passkey if the address allows it, authenticator app with QR code and key. Then ten recovery codes: copy, download, "I have saved them" | no |
| 4 | "How should it look?" | Three presets as living previews, then accent and background. Everything changes at once | yes |
| 5 | "Where should your apps run?" | If installed from a Proxmox host, it is already connected and shown with its CPU, memory and disks: "Looks good". Otherwise "Add a Proxmox host" (one line to paste in its shell, then it appears by itself), "Use this machine", or "I only want to connect apps I already have" | yes |
| 6 | "Where should your data and backups go?" | Proposal from the real disks. Warns if both are on the same one | yes, with a notice on Home |
| 7 | "Do you have a domain?" | Domain and DNS provider, tested at once. "Not yet" explains in one sentence what works without | yes |
| 8 | "What should be your first app?" | Eight tiles that suit most people: Jellyfin, Immich, Paperless-ngx, Nextcloud, Vaultwarden, AdGuard Home, Home Assistant, Ollama. An app appears only if its recipe is finished. Then "All apps" | yes |
| 9 | Progress | The installation from `docs/PROVISIONING.md` section 3 in plain words. While it runs: "Look around already" leaves the wizard | |
| 10 | "Let there be Jellyfin." | The app, working, with "Open Jellyfin". Below: "Show me around" and "I'll find my way" | |

**Until apps can be installed (phase 5)** the wizard ends after step 5 with the tour on Home, and "Use this machine" is not offered. Steps 6 and 7 come with it, because before that their answers change nothing. The tour begins on Home, whose first button is "Connect an app". Nobody is asked a question whose answer does nothing yet. Texts of the tour say "connect" until then, not "install".

Steps 5 to 7 describe the gateway, certificates and internal DNS as "a proper address for every app" and set them up in the background once a host and a domain are known.

What was skipped is on Home as the card "Finish setting up": one row per open point, each can be hidden for good.

**One moment.** When the wizard is done, the artwork goes from almost black to its normal light once, over 900ms. The only decorative animation in the whole product. Not with `prefers-reduced-motion`. Never again after that.

**People who are invited** see steps 1 to 4 only (without the setup code), then the tour. They can skip step 3 if their role does not demand a second factor (D37). The page then says that they cannot sign in from the internet without one.

## 2. The tour

Six short steps that point at the real buttons of the real page, not at pictures.

| Step | Points at | Says (English) |
|---|---|---|
| 1 | Sidebar | Your apps live here. Drag them into the order you like. |
| 2 | "Add app" | Install something new, or connect what you already have. |
| 3 | Search | Press Ctrl K from anywhere. It finds pages, files, films and actions. |
| 4 | Home, "Customise" | Arrange this page the way you need it. |
| 5 | Status bar, tasks | Long jobs run on without you. You find them here. |
| 6 | Alerts and help | Problems show up here. This tour is in the help menu if you want it again. |

- A dimmed page, the target cut out with a ring in the accent, a small card beside it with text, "Back", "Next" and "**Skip tour**". Always visible, also reachable with `Esc`. Skipping asks nothing back.
- Counter "2 of 6". Arrow keys work. Focus stays in the card and the text is read out.
- The target can be used during its step: whoever presses `Ctrl K` in step 3 sees the search, and the tour goes on afterwards.
- It starts once per person, after the wizard, and never by itself again. "Help" in the rail (icon `info-box` or similar) holds: Show me around, Shortcuts, Documentation, Report a problem.
- **Steps are filtered by rights.** A guest gets steps 1, 3 and 6. Nobody is shown a button they do not have.
- Steps are data (`apps/web/src/tour/steps.ts`): target by `data-tour` name, text key, required right, page. A target that is not there is left out. An end-to-end test runs the tour for each role and fails if a target is gone, so the tour cannot rot.

**Apps bring their own short tour,** at most three steps, offered as one line on the app's first page: "New here? Show me around." with a close button. It never starts by itself.

## 3. Hints

No tips of the day, no popups, no "Did you know". Two quiet things only: empty pages that explain their first step, and shortcuts shown beside actions.

## 4. Done when

- [ ] Somebody who has never used Proxmox or Docker gets to a working app without asking. Tried with a real person if the owner can arrange one.
- [x] Closing the browser at each step and coming back works.
- [ ] (Steps 1 to 4 done, `tests/e2e/start.spec.ts`; the rest with phases 3 to 5.) Every skip leads to a working app, and what was skipped can be done later from Home and Settings with the same pages.
- [x] The tour works at 1024 and 1920px, in both languages, by keyboard, and can be skipped at every step.
- [x] Every sentence was read aloud in both languages: steps 1 to 4 and the tour on 29.12.2026. Again when steps 5 to 10 are built.
