---
paths:
  - "agent/**"
---

# Files of the agent

- Read `docs/AGENT.md` completely before changing anything here.
- Build and test in the image `golang:1.27.5-trixie`. Go is not installed on this machine.
- A change to the change procedure needs a new crash test for the step it touches.
- No shell, no command text built from input, no dependency outside the Go standard library.
- Try it only on containers and VMs made for tests.
