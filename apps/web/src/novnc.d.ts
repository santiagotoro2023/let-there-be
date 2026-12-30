/** The parts of noVNC that `ui/RemoteScreen.tsx` uses. It brings no types. From its docs/API.md. */
declare module '@novnc/novnc' {
  export default class RFB extends EventTarget {
    constructor(
      target: HTMLElement,
      channel: WebSocket,
      options?: { shared?: boolean; credentials?: { password?: string } },
    )
    background: string
    scaleViewport: boolean
    focusOnClick: boolean
    sendCtrlAltDel(): void
    sendKey(keysym: number, code: string, down?: boolean): void
    focus(options?: FocusOptions): void
    disconnect(): void
  }
}
