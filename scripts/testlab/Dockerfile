# The program that runs the VM of the test lab, and what prepares Proxmox's installer for it.
FROM debian:trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl iproute2 openssh-client \
  && curl -fsSLo /usr/share/keyrings/proxmox-archive-keyring.gpg \
    https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg \
  && echo 'deb [signed-by=/usr/share/keyrings/proxmox-archive-keyring.gpg] http://download.proxmox.com/debian/pve trixie pve-no-subscription' \
    > /etc/apt/sources.list.d/proxmox.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends \
    proxmox-auto-install-assistant qemu-system-x86 qemu-utils ovmf xorriso \
  && rm -rf /var/lib/apt/lists/*
COPY machine.sh /machine.sh
ENTRYPOINT ["/bin/bash", "/machine.sh"]
