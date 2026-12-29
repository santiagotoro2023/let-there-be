# Words

Load the `human-copy` skill before writing visible text. This file adds what is special to this project.

## Voice

Plain, exact and calm, like a note from a colleague who knows the machine and has time for you. No praise, no exclamation marks, no "Oops". The app does not talk about itself and never says "we".

Write for somebody who has never run a server: say what it means before how it is called. "A proper address for every app" first, "reverse proxy" in the explanation behind it. Technical words are fine where the reader came for them, for example on a VM's page.

The name: `docs/NAMING.md`. It is never translated.

## Rules for both languages

- Buttons name the action: "Stop VM", not "OK" or "Confirm". The toast repeats the verb: "VM stopped".
- Errors have two parts: what happened, then what to do. Include the service's own message, word for word, in a "Details" section that can be opened.
- Name the thing: "Stop web-01?", not "Stop this item?".
- Times: relative up to 24 hours ("4 minutes ago"), then a date. The exact time is in a tooltip.
- Service terms stay as the service writes them: Proxmox says "snapshot", so does the app.
- An unknown value is shown as "Unknown". Never as 0, a dash or an empty cell.

## English

British spelling, sentence case, contractions allowed.

## German

- Address: "du". No "Sie" anywhere.
- Swiss spelling: always **ss**, never the letter eszett. A unit test fails the build if that letter appears in the German texts.
- This replaces the spelling and number rules in the `human-copy` skill.
- Quotation marks: «so».
- Use the infinitive on buttons: "VM stoppen", "Speichern".
- Write German from the meaning, never from the English sentence. The owner: "no weird text that doesn't translate well". Test: read it aloud to yourself. Would a person in Zurich say it? If a phrase only works in English, use a plain one in both languages.
- No English joke, idiom or pun anywhere in the interface, except the three places in `docs/NAMING.md`.
- Use the German word where people really use it, and the technical term where they do not: "Dokument", "Einstellungen", but "Snapshot", "Container", "Proxy".

## Formats

| | English | German (Switzerland) |
|---|---|---|
| Locale for `Intl` | `en-GB` | `de-CH` |
| Date | 28 Dec 2026 | 28.12.2026 |
| Time | 17:05 | 17:05 |
| Number | 1,250.5 | 1'250.5 |
| Size | 4.7 GB | 4.7 GB |

Always format through `Intl`, never by hand. `de-CH` prints the thousands mark as ’ (U+2019). Leave it as `Intl` gives it. Sizes: memory in binary units (GiB), files and disks as the service shows them, and never both in one table. Time zone: the browser's. The server stores UTC.

## Glossary

One word per thing, everywhere.

| Thing | English | German |
|---|---|---|
| A thing you install or connect | App | App |
| Everything that runs somewhere, including Proxmox and NGINX | Service | Dienst |
| Machine that runs VMs | Host | Host |
| Shared folder with films, photos and so on | Library | Bibliothek |
| How an app is installed | Recipe (only in documents) | Rezept (nur in Dokumenten) |
| Its address and credential | Connection | Verbindung |
| Start page | Home | Übersicht |
| Member of a Proxmox cluster | Node | Knoten |
| Virtual machine | VM | VM |
| LXC | Container | Container |
| Clean stop | Shut down | Herunterfahren |
| Hard stop | Stop | Stoppen |
| Start again | Restart | Neu starten |
| NGINX virtual host | Site | Website |
| Where NGINX sends requests | Target | Ziel |
| Log of what was done in the app | Activity | Verlauf |
| Something that needs attention | Alert | Meldung |
| The service's own interface | Original interface | Originaloberfläche |
| Go back to the previous version | Roll back | Zurücksetzen |

## Fixed texts

Use these exactly. They set the tone for the rest.

| Where | English | German |
|---|---|---|
| Home, all well | Everything is running. | Alles läuft. |
| Home, one problem | 1 service needs attention. | 1 Dienst braucht Aufmerksamkeit. |
| Home, several | {n} services need attention. | {n} Dienste brauchen Aufmerksamkeit. |
| Wizard, second factor | How do you want to prove it's you? | Wie willst du dich ausweisen? |
| Wizard, host | Where should your apps run? | Wo sollen deine Apps laufen? |
| Wizard, domain | Do you have a domain? | Hast du eine Domain? |
| Wizard, first app | What should be your first app? | Mit welcher App willst du anfangen? |
| Skip | Skip for now | Später |
| Wizard done | Let there be {name}. | {name} ist bereit. |
| Tour offer | Show me around | Zeig mir alles |
| Tour refused | I'll find my way | Ich finde mich zurecht |
| Tour, leave | Skip tour | Rundgang beenden |
| Empty Home | Your apps will show up here. Install one, or connect one you already have. | Hier erscheinen deine Apps. Installiere eine oder verbinde eine, die schon läuft. |
| Install, running | Installing {name}. You can close this page. | {name} wird installiert. Du kannst die Seite schliessen. |
| Install, failed | {name} could not be installed: {reason}. Nothing was left behind. | {name} konnte nicht installiert werden: {reason}. Es blieb nichts zurück. |
| Not enough memory | {name} needs {n} GiB of memory. {host} has {m} GiB free. | {name} braucht {n} GiB Arbeitsspeicher. Auf {host} sind {m} GiB frei. |
| Remove, keep data | Remove {name} and keep its data | {name} entfernen, Daten behalten |
| Remove, delete data | Remove {name} and delete its data | {name} entfernen und Daten löschen |
| Backup on same disk | The backup is on the same disk as your data. If the disk fails, both are gone. | Das Backup liegt auf derselben Disk wie deine Daten. Fällt sie aus, ist beides weg. |
| Not reachable | {name} does not answer. Last contact {time}. | {name} antwortet nicht. Letzter Kontakt {time}. |
| Credential rejected | {name} rejected the key. Enter a new one. | {name} hat den Schlüssel abgelehnt. Gib einen neuen ein. |
| Missing permission | The key for {name} may not do this. It needs {permission}. | Der Schlüssel für {name} darf das nicht. Es fehlt {permission}. |
| Certificate changed | {name} shows a different certificate than before. Check it before you continue. | {name} zeigt ein anderes Zertifikat als bisher. Prüfe es, bevor du weitermachst. |
| Shut down | Shut down {name}? | {name} herunterfahren? |
| Stop, text | This is like pulling the plug. Unsaved data in the VM is lost. | Das ist, wie den Stecker zu ziehen. Nicht gespeicherte Daten in der VM gehen verloren. |
| Own machine | This app runs on {name}. If you stop it, you can only start it again in Proxmox. | Diese App läuft auf {name}. Wenn du die VM stoppst, kannst du sie nur in Proxmox wieder starten. |
| Delete document | Move {name} to the trash? | {name} in den Papierkorb verschieben? |
| NGINX test failed | NGINX rejected the change. Nothing was applied. | NGINX hat die Änderung abgelehnt. Nichts wurde übernommen. |
| NGINX countdown | Keep this change? It rolls back in {n} seconds. | Änderung behalten? In {n} Sekunden wird sie zurückgesetzt. |
| NGINX keep | Keep change | Änderung behalten |
| NGINX rolled back | The change was rolled back. The previous configuration is active. | Die Änderung wurde zurückgesetzt. Die vorherige Konfiguration ist aktiv. |
| Filter finds nothing | Nothing matches these filters. | Zu diesen Filtern passt nichts. |
| Offline | No connection to the server. Trying again. | Keine Verbindung zum Server. Neuer Versuch läuft. |
| Open original | Open in {name} | In {name} öffnen |

## Never in this app

"Dashboard" as a title, "Welcome back", "Let's get started", "Powered by", "Seamless", "Manage all your services in one place", "Something went wrong", "Are you sure?", "Successfully".
