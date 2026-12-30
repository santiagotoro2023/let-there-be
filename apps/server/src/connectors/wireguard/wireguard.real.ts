import { speaksWithWireguard } from './suite.ts'

// scripts/test-agent-real.sh starts one and says where it is.
const { WIREGUARD_URL = '', WIREGUARD_SECRET = '', WIREGUARD_FINGERPRINT = '' } = process.env

speaksWithWireguard(() =>
  Promise.resolve({
    address: new URL(WIREGUARD_URL),
    ...{ secret: WIREGUARD_SECRET, fingerprint: WIREGUARD_FINGERPRINT },
    close: () => Promise.resolve(),
  }),
)
