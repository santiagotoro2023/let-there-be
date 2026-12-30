# What of WireGuard works here

Version 1.0.20210914. The names are those of `wg(8)` and `wg-quick(8)` of Debian 13, the only two programs that read the file. `scripts/check-coverage.mjs` fails when one of them has no line here. The states are explained in `docs/CONNECTORS.md`, "Coverage".

## The server

| Name | What it does | Place here | State |
|---|---|---|---|
| `Address` | Its addresses in the VPN | Server, "Network of the VPN" | done |
| `ListenPort` | Where it listens | Server, "Network of the VPN" | done |
| `MTU` | Largest packet | Server, "Network of the VPN" | done |
| `PrivateKey` | Who it is | Server, "New key". Never read out | done |
| `DNS` | Who the server asks for names | Of the file of a device, where it matters: Server, "For your devices" | same |
| `FwMark` | Marks packets for routing rules of one's own | Stays as somebody wrote it | next |
| `Table` | Into which routing table the routes go | Stays as somebody wrote it | next |
| `PreUp` | Command before the start | Shown on Server and kept. Not writable: whoever got hold of our key would be root there (`docs/SECURITY.md`) | original only |
| `PostUp` | Command after the start | The same | original only |
| `PreDown` | Command before the end | The same | original only |
| `PostDown` | Command after the end | The same | original only |
| `SaveConfig` | Writes the running state over the file at the end | Would undo our changes and lose names | impossible |

## A device

| Name | What it does | Place here | State |
|---|---|---|---|
| `PublicKey` | Who it is | Device, "Connection" | done |
| `PresharedKey` | A second secret per device | Made for every device, renewed with "New key" | done |
| `AllowedIPs` | Its address, and networks behind it | Device, "All options" | done |
| `PersistentKeepalive` | Sign of life | Device, "All options" | done |
| `Endpoint` | Where to call it | Shown on the device. WireGuard learns it from each call, a fixed one is only for servers that call each other | next |
