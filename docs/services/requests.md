# Requests and downloads

Phase 7, after Jellyfin and qBittorrent are connected (D64). Games for RomM are a fourth kind beside films, series and music (D67, `docs/TOGETHER.md`). Not an app of its own but what several apps do together: somebody asks for a film, and some time later it is on the TV. The owner: "make it a nice experience".

**Nothing here has been confirmed against a real installation yet.** Read each project's own API description first (`docs/services/README.md`), then correct this file.

## Who does what

| Part | Does | Seen by |
|---|---|---|
| Our page "Requests" | Search, ask, approve, follow | Everybody who may |
| Radarr, Sonarr, Lidarr | Know films, series and music, choose a release, rename and sort finished files | Admins only |
| Prowlarr | Keeps the sources in one place and gives them to the other three | Admins only |
| qBittorrent | Downloads | Admins, and members who may |
| Jellyfin | Plays, and says what is already there | Everybody who may |

- **Requests are ours**, not a further app's: they need our people, rights, alerts and design, and must cover films, series **and** music in one place.
- **One installation.** "Requests and downloads" in Add app is one entry with four ticks: films, series, music, games. It installs what these need, connects everything (keys, folders, categories) and asks for nothing that can be worked out. Each part can also be connected if it already exists.
- **Before phase 7:** these projects may have no image of their own. `docs/RECIPES.md` forbids images from unknown people, so check who builds them and write the exception into `docs/DECISIONS.md` with a reason.
- Everything lies on one disk, so that a finished file is linked into the library instead of copied, and sharing can go on.

## Without sources nothing is found

We bring no list of sources, suggest none and link to none. The owner adds their own in the settings. Until then the page says so and leads there. What people download is their responsibility, and one sentence in the setup says that, once.

## What people see

**Requests** (Media group, a page beside Jellyfin):

- One search field for films, series and music, with posters. Each result says where it stands: "Already here" (opens it), "Requested", "Downloading, 40 minutes left", or the button "Request".
- A series asks which seasons: all, the newest, or chosen ones, and whether new episodes come by themselves. Music asks: one album or everything by the artist.
- **My requests:** waiting, approved, searching, downloading with time left, ready. "Not found yet, still looking" is a state and no error. A refused one shows the reason, if there is one.
- When it is ready, whoever asked gets an alert with "Watch now". No word about torrents, releases or servers.

**For admins and those who may:**

- **Waiting for approval:** approve, refuse with a reason, change quality first. Several at once. Shown on Home while something waits.
- **Choose by hand:** from any request or title "Choose a release": all that was found with size, quality, language, age and number of sources, sortable, unsuitable ones marked with the reason. One click downloads it.
- **Add a download yourself:** a magnet link or a file, with or without a title it belongs to. A finished file that fits nothing waits under "Sort by hand".
- "Not this one, find another": removes a bad download, remembers it and searches again.

## Settings

All under "Requests and downloads", simple first, the rest under "Advanced" (`docs/UX.md` section 2).

| Setting | Choices | Default |
|---|---|---|
| Who may request | People, groups, roles, per kind | Members: yes. Guests: no |
| Approval | Everything, over the limit, nothing. Per role | Everything, except from admins |
| Limit | Number per week, per role | 5 for members |
| Download automatically | After approval, only suggest releases, never | After approval |
| Quality | "Small", "Good", "Best", each with its size per hour shown; own profiles under Advanced | Good |
| Languages | Sound and subtitles, in order | Language of the owner |
| Better version later | Replace if a better one appears, up to a quality | Off |
| New episodes and albums | Automatically, ask, never | Automatically for followed series |
| When | Any time, or a time window. Speed limits by time | Any time |
| Space | Stop below a free amount, limit per library | Stops at 10% free |
| Keep sharing | Until a ratio or a time | From the sources' own rules, otherwise ratio 1 |
| Tidy up | Suggest what nobody has watched for a year. Never deletes by itself | Off |

## Done when

- [ ] From a working Jellyfin to the first request on the TV: nobody typed a path, a port or a key.
- [ ] The way "request, approve, download, sorted, in Jellyfin, alert" runs by itself. Tested in the lab with films in the public domain and a source of our own.
- [ ] A member never sees releases, sources or qBittorrent. Tested with the table of rights.
- [ ] Full disk, source gone, download without anybody sharing, wrong file: each says what happened and what to do.
- [ ] Each part can be stopped, updated and removed alone, and the page says what does not work meanwhile.
- [ ] Every setting above works and can be found with the search.
