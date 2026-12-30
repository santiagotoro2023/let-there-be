# VPN: WireGuard, OpenVPN, Tailscale

WireGuard: phase 4 (D72). OpenVPN: phase 4 too, after NGINX (D76). Tailscale: phase 9. Group Network. Headline on Home: "{n} connected". All three can be installed and connected (D29), also side by side. None runs today. The wizard recommends WireGuard: the simplest that depends on nobody.

## Same pages for all three

- **List panel:** servers, then devices with name, person, connected or last contact.
- **Device:** address, last contact, traffic with chart, what it may reach (whole network, only the internet, only chosen apps), rename, on or off, new key, delete (level 3).
- **New device:** name and person, one click, then the QR code and the file at once, with three sentences for each system on how to use it.
- **Server:** state, address, port, network, DNS for devices. A log only for OpenVPN and Tailscale: WireGuard writes none. Changes run through the change procedure with countdown (`docs/AGENT.md`).
- **"Can I be reached?"** It asks for the public address, whether the provider shares it (CGNAT), whether the name leads there, and says what to enter in the router. Whether the port is open cannot be asked from inside: WireGuard answers nobody without a key, on purpose. The proof is a device that has connected from outside, and the page says whether there was one. The check sends one question (STUN) to `stun.cloudflare.com`, only after a click. If the connection is behind CGNAT, say that WireGuard and OpenVPN will not work from outside without a rented server, and that Tailscale will.

A device's configuration contains a private key. It is made on the server, shown once after a click, never stored or logged, and sent with `Cache-Control: no-store`. Losing it means making a new key.

The device a person is using right now cannot be turned off or deleted by them: the page says why.

## WireGuard

Plain WireGuard from Debian in the kernel, on its own small VM or on the gateway, managed by the agent's module `wireguard`. No wg-easy, because its API is declared unstable by the project.

- One file, `/etc/wireguard/wg0.conf`. Handwritten parts stay as they are; our devices stand in marked blocks.
- Adding, changing and removing a device: only what differs between the file and the running server is touched, with `wg set ... remove` and `wg addconf`, so that others stay connected. Not `wg syncconf`: it writes every device again, and under load it now and then cut off one that was just sending (6 of 12 tries, Linux 6.12, without any change in the file).
- State from `wg show wg0 dump`: last handshake (more than 180 seconds ago means not connected), traffic, address.
- Keys with `wg genkey` and an extra pre-shared key per device.
- Calls: `GET`, `PUT /wireguard` (with the SHA-256 of the state it is based on; answers with the change that waits, or none), `POST /wireguard/devices`, `PUT`, `DELETE /wireguard/devices/{id}`, `POST /wireguard/devices/{id}/key`, `GET /wireguard/history/{id}` (one day by the minute, in memory only), `POST /wireguard/outside`, `POST /changes/{id}/keep` and `/rollback`.
- What a device may reach is a table of its own in nftables, `let_there_be_vpn`. Docker's own rules on the same machine are left alone.
- **The guide** (`/guide/wireguard/where`): a small machine on the connected Proxmox (1 core, 512 MB, 4 GB, `core/placing.ts`) or a machine that exists, then the address from outside, then the first device with its code.
- Who comes through the VPN comes from the address of its machine, so nobody can tell which device they use. Therefore no connected device that reaches home can be turned off, limited, given a new key or deleted from there (`cutsOff` in the connector).
- An existing wg-easy can be connected through its HTTP API under `/api` with basic authentication. That does not work for accounts with a second factor. Pin the tested version.

## OpenVPN

From Debian, on its own small VM, managed by the module `openvpn`.

- Certificates with `easy-rsa`: own certificate authority, one certificate per device, a list of revoked ones that the server reads. Deleting a device revokes its certificate. The authority's key stays on that VM, readable only by the agent, and is in the backup.
- State through the management interface: a Unix socket, never a network port, because the protocol has no encryption. `status 3` lists clients, `client-kill {CID}` disconnects one, `state` and `log` for the server page. Real-time messages can arrive between answers: read line by line and sort them out.
- The configuration for a device is one `.ovpn` file with everything in it. Use `tls-crypt-v2`.
- Test: `openvpn --config` cannot check a file without starting it. So start the new configuration on another port in a network namespace first, connect a test client, then switch.

## Tailscale

A service on the internet with its own API; nothing of ours is reachable from outside. Say in the connect sheet that device names and addresses are known to Tailscale. Headscale, the self-hosted counterpart, is in the catalogue.

- Access with an OAuth client: `POST https://api.tailscale.com/api/v2/oauth/token`, the token lives one hour. The client needs the scopes `devices:core`, `auth_keys` and `dns:read`, and a tag, which Tailscale demands for the first two.
- Read the API reference for the exact calls to list devices, authorise, rename, expire a key, delete, set routes, and change the access policy. Do not write them from memory.
- Installing: a small VM as subnet router and, if wanted, exit node, signed in with a one-time auth key made through the API.
- Changes of the access policy: show as diff, let Tailscale check it first, then apply.

## Done when

- [ ] For each of the three: from "Install" to a phone and a computer that reach an app at home, tried from another network.
- [ ] Adding a device does not interrupt the others.
- [ ] A deleted device cannot connect any more.
- [ ] The agent's crash tests pass for the server configuration of WireGuard and OpenVPN.
- [ ] Nobody can lock themselves out: tried by changing port, network and keys while connected through that VPN.
