import { get } from 'node:https'

// For Docker, inside the container: is it there, and does its database answer?
// Its own certificate is not checked, because the question goes to this machine and holds nothing.
get('https://127.0.0.1:8443/healthz', { rejectUnauthorized: false, timeout: 4000 }, (answer) => {
  process.exit(answer.statusCode === 200 ? 0 : 1)
})
  .on('timeout', () => process.exit(1))
  .on('error', () => process.exit(1))
