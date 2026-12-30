/**
 * Systems that are ready to run, from their makers. Every address was asked on 30 December 2026. They
 * always lead to the latest build. Proxmox takes a disk only with one of its own endings, whatever
 * the maker calls it.
 */
export const readySystems = [
  {
    ...{ name: 'Debian 13', user: 'debian', file: 'debian-13-genericcloud-amd64.qcow2' },
    url: 'https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2',
  },
  {
    ...{ name: 'Debian 12', user: 'debian', file: 'debian-12-genericcloud-amd64.qcow2' },
    url: 'https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-genericcloud-amd64.qcow2',
  },
  {
    ...{
      name: 'Ubuntu 26.04 LTS',
      user: 'ubuntu',
      file: 'ubuntu-26.04-server-cloudimg-amd64.qcow2',
    },
    url: 'https://cloud-images.ubuntu.com/releases/26.04/release/ubuntu-26.04-server-cloudimg-amd64.img',
  },
  {
    ...{
      name: 'Ubuntu 24.04 LTS',
      user: 'ubuntu',
      file: 'ubuntu-24.04-server-cloudimg-amd64.qcow2',
    },
    url: 'https://cloud-images.ubuntu.com/releases/24.04/release/ubuntu-24.04-server-cloudimg-amd64.img',
  },
  {
    ...{ name: 'Rocky Linux 10', user: 'rocky', file: 'Rocky-10-GenericCloud-Base.x86_64.qcow2' },
    url: 'https://dl.rockylinux.org/pub/rocky/10/images/x86_64/Rocky-10-GenericCloud-Base.latest.x86_64.qcow2',
  },
  {
    ...{ name: 'AlmaLinux 10', user: 'almalinux', file: 'AlmaLinux-10-GenericCloud.x86_64.qcow2' },
    url: 'https://repo.almalinux.org/almalinux/10/cloud/x86_64/images/AlmaLinux-10-GenericCloud-latest.x86_64.qcow2',
  },
  {
    ...{
      name: 'openSUSE Leap 16.0',
      user: 'opensuse',
      file: 'Leap-16.0-Minimal-VM.x86_64-Cloud.qcow2',
    },
    url: 'https://download.opensuse.org/distribution/leap/16.0/appliances/Leap-16.0-Minimal-VM.x86_64-Cloud.qcow2',
  },
] as const

/** Who can sign in on it, from its file name. */
export const userFor = (file: string): string =>
  readySystems.find(({ name }) => {
    const [word = ''] = name.toLowerCase().split(/[\s]/)
    return file.toLowerCase().includes(word === 'opensuse' ? 'leap' : word.replace('linux', ''))
  })?.user ?? 'admin'

type Kind = 'disk' | 'disc' | 'template'
const clean = (name: string) => name.replaceAll(/[^\w.-]/g, '-')

/** The end of an address, as a file name that Proxmox takes. */
export function fileNameFor(url: string, kind: Kind): string {
  if (!URL.canParse(url)) return ''
  const last = new URL(url).pathname.split('/').at(-1) ?? ''
  const name = clean(last.replaceAll('%20', '-'))
  return kind === 'disk' ? name.replace(/\.img$/, '.qcow2') : name
}

/** The same for a file from here. What a `.img` is, its first bytes say: Proxmox looks at them too. */
export async function fileNameOf(file: File, kind: Kind): Promise<string> {
  const name = clean(file.name)
  if (kind !== 'disk' || !name.endsWith('.img')) return name
  const first = new TextDecoder('latin1').decode(await file.slice(0, 4).arrayBuffer())
  return name.replace(/\.img$/, first === 'QFI\u00fb' ? '.qcow2' : '.raw')
}
