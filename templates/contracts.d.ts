export type Rule = {
  id: string
  name: string
  priority: number
  scope: string
  version: string
  origins: string[]
  optional?: boolean
  home?: string
  purposes?: Record<string,string>
}
export type Format = 'original' | 'mp4' | 'frames' | 'cover'
export type Presentation = 'markdown' | 'inline' | 'zip'
export type Variant = { format: Format, fileRef: string, mime: string, bytes: number }
export type Asset = {
  id: string
  kind: 'image' | 'video'
  alt?: string
  variants: Variant[]
  thumbnail?: string
  /** Decoded dimensions of the file offered to the user. */
  width?: number
  height?: number
  problem?: string
  /** Total duration in seconds, only when exposed by the post. */
  duration?: number
  /** A poster URL was present but it did not yield a valid still image. */
  posterUnavailable?: boolean
  /** Video metadata only, even in the full build. */
  posterOnly?: boolean
}
export type ContextItem = {
  id: string
  url: string
  /** The verified post behind a short link. */
  canonical?: string
  title?: string
  author?: string
  publishedAt?: string
  expectedImages?: number
  resolver?: 'tgx'
  text: string
  quotes: { url: string, author?: string, text: string, label?: '引用帖' | '可见评论' | '转发原文' }[]
  assets: Asset[]
  warnings: string[]
}
export type ReadContext = {
  job: string
  owner: string
  tab: number
  windowId: number
  openUrl?: string
  redditComments?: boolean
  xResolver?: 'local' | 'tgx'
  signal: AbortSignal
  progress(text: string): void
}
export type Source = Rule & {
  sampleUrl?: string
  inputLabel?: string
  placeholder?: string
  description?: string
  match(url: string): boolean
  normalize(url: string): { id: string, url: string, openUrl?: string, short?: boolean } | null
  extract(url: string, signal: AbortSignal, ctx: ReadContext): Promise<ContextItem>
}
export type Editor = { root: HTMLElement, editor: HTMLElement }
export type Snapshot = {
  text: string
  anchors: {index: number, end: number, url: string}[]
  version: string
}
export type Caps = {
  types: string[]
  disabledTypes?: string[]
  video: Format[]
  zip?: { maxEntries: number, maxBytes: number, notice: string }
  maxFiles: number
  maxText: number
  maxVideo: number
  maxImage: number
  text: boolean
  attach: boolean
  send: boolean
  ready: boolean
}
export type Attachment = {
  id: number
  node: Element
  name: string
  text: string
  busy: boolean
  failed: boolean
  ready: boolean
  complete: boolean
}
export type Target = Rule & {
  shortcut?: 'mod-enter'
  maySend?(node: Element): boolean
  match(page: URL | Location): boolean
  findEditor(): Editor | null
  sendButton(ctx: Editor): HTMLElement | null
  capabilities(ctx: Editor): Caps
  snapshot(editor: HTMLElement): Snapshot
  attachments(ctx: Editor): Attachment[]
  appendText(ctx: Editor, text: string, guard: (duringWrite?: boolean)=>void, signal: AbortSignal, writing: (v:boolean)=>void): Promise<Snapshot>
  attachFiles(ctx: Editor, files: File[], verify: (f:File)=>Promise<void>): Promise<void>
  verifyReady(ctx: Editor, prior: Attachment[], file: File|null, signal: AbortSignal, guard:()=>void, timeout?:number, draftOnly?:boolean): Promise<{ready:boolean,attachments:Attachment[]}>
  prepareSentCheck(): Set<Element>
  sendOnce(ctx: Editor): {requested: boolean}
  verifySent(ctx: Editor, prior: Set<Element>, expected: string, signal: AbortSignal, documentName?:string): Promise<{confirmed:boolean}>
  inspect(ctx: Editor | null, presentation?: Presentation, fallbackInline?: boolean): object
}
