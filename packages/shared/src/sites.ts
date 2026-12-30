import { z } from 'zod'

/** Websites that NGINX hands on to the apps behind it (docs/services/nginx.md). */
const network = z.union([z.cidrv4(), z.cidrv6()])
const address = z.union([z.ipv4(), z.ipv6()])

/** `*.home.example.com` stands for everything directly below it. */
export const siteName = z
  .string()
  .max(253)
  .regex(/^(\*\.)?([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)*[a-z\d]([a-z\d-]{0,61}[a-z\d])?$/)

/** NGINX would read a `$` as one of its variables. */
const certificatePath = z
  .string()
  .max(300)
  .regex(/^\/[\w ./@+-]+$/)

export const siteForm = z.strictObject({
  names: z.array(siteName).min(1).max(30),
  target: z.strictObject({
    scheme: z.enum(['http', 'https']),
    host: z.union([
      address,
      z.string().regex(/^(?=.{1,253}$)[a-zA-Z\d]([a-zA-Z\d._-]*[a-zA-Z\d])?$/),
    ]),
    port: z.int().min(1).max(65_535),
  }),
  /** For chats, consoles and everything else that keeps a line open. */
  websocket: z.boolean(),
  /** The largest upload in MiB. 0: as large as somebody likes. */
  upload: z.int().min(0).max(1_048_576),
  /** Who may come here. Empty: everybody. */
  allowed: z.array(z.union([address, network])).max(50),
  /** Paths on that machine. Without one the site is only there without encryption. */
  certificate: z.strictObject({ chain: certificatePath, key: certificatePath }).nullable(),
  /** Whoever comes without encryption is sent on to the encrypted one. */
  forced: z.boolean(),
  /** More lines in the words of NGINX, for what this form does not know. */
  more: z.string().max(20_000),
})
export type SiteForm = z.infer<typeof siteForm>

/** Made here and still as we wrote it, changed by somebody since, or never ours. */
export const siteKinds = ['ours', 'changed', 'foreign'] as const
export type SiteKind = (typeof siteKinds)[number]

export const webSite = z.strictObject({
  names: z.array(z.string()),
  listen: z.array(z.string()),
  certificate: z.string(),
  targets: z.array(z.string()),
  root: z.string(),
  redirect: z.string(),
  file: z.string(),
  line: z.number(),
  accessLog: z.string(),
  errorLog: z.string(),
  kind: z.enum(siteKinds),
  isOn: z.boolean(),
  /** What it was made from. Only for our own. */
  form: siteForm.nullable(),
})
export type WebSite = z.infer<typeof webSite>

export const webSaying = z.strictObject({
  level: z.string(),
  text: z.string(),
  file: z.string(),
  line: z.number(),
})
export type WebSaying = z.infer<typeof webSaying>

export const webFile = z.strictObject({
  path: z.string(),
  digest: z.string(),
  size: z.number(),
  link: z.string(),
  isActive: z.boolean(),
  /** A private key or passwords. It is never shown. */
  isSecret: z.boolean(),
  isReadable: z.boolean(),
})
export type WebFile = z.infer<typeof webFile>

export const webServer = z.strictObject({
  machine: z.string(),
  version: z.string(),
  container: z.string(),
  folder: z.string(),
  isRunning: z.boolean(),
  /** The files on the disk would not start. */
  isBroken: z.boolean(),
  sites: z.array(webSite),
  files: z.array(webFile),
  /** Files that we could not make sense of. */
  unread: z.array(z.string()),
  sayings: z.array(webSaying),
  networks: z.array(z.string()),
  waiting: z.strictObject({ id: z.string(), secondsLeft: z.number() }).nullable(),
})
export type WebServer = z.infer<typeof webServer>

const path = z
  .string()
  .max(400)
  .regex(/^\/[^\p{Cc}]+$/u)
/** Files as they should be. Without a text and a link, the file goes. */
export const webDraft = z.strictObject({
  files: z
    .array(
      z.strictObject({
        path,
        /** Of the state that it is based on. Empty: there was nothing. */
        digest: z.string().max(100),
        text: z.string().max(524_288).nullable(),
        link: z.string().max(400),
      }),
    )
    .min(1)
    .max(50),
})
export type WebDraft = z.infer<typeof webDraft>

/** What a wish means in files, and whether NGINX would take it. */
export const webPreview = z.strictObject({
  files: z.array(webDraft.shape.files.element.extend({ before: z.string().nullable() })),
  works: z.boolean(),
  sayings: z.array(webSaying),
})
export type WebPreview = z.infer<typeof webPreview>

/** What somebody wants, before it is files. A file is named by its path. */
export const webWish = z.union([
  /** A site from the form: a new one, or another version of the one in that file. */
  z.strictObject({ form: siteForm, file: path.nullable() }),
  /** Files as somebody has written them. */
  webDraft,
  z.strictObject({ remove: path }),
  z.strictObject({ turn: path, on: z.boolean() }),
  /** As it was before a certain change. */
  z.strictObject({ before: z.string().regex(/^[\w.-]{1,64}$/) }),
])
export type WebWish = z.infer<typeof webWish>

export const webChanges = z.strictObject({
  changes: z.array(
    z.strictObject({
      id: z.string(),
      at: z.string(),
      state: z.string(),
      files: z.array(z.string()),
    }),
  ),
})
export type WebChanges = z.infer<typeof webChanges>

/** Who answers right now: sites here, and the apps behind them. */
export const webReplies = z.strictObject({
  sites: z.array(z.strictObject({ name: z.string(), door: z.string(), works: z.boolean() })),
  targets: z.array(z.strictObject({ target: z.string(), works: z.boolean() })),
})
export type WebReplies = z.infer<typeof webReplies>
