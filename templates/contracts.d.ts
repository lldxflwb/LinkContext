export type Rule = {
  id: string
  name: string
  priority: number
  scope: string
  version: string
  origins: string[]
  purposes?: Record<string,string>
}
export type Format = 'original' | 'mp4' | 'frames' | 'cover'
export type Variant = { format: Format, fileRef: string, mime: string, bytes: number }
export type Asset = {
  id: string
  kind: 'image' | 'video'
  alt?: string
  variants: Variant[]
  thumbnail?: string
  problem?: string
  /** Total duration in seconds, only when exposed by the post. */
  duration?: number
  /** A poster URL was present but it did not yield a valid still image. */
  posterUnavailable?: boolean
}
export type ContextItem = {
  id: string
  url: string
  title?: string
  author?: string
  publishedAt?: string
  text: string
  quotes: { url: string, author?: string, text: string }[]
  assets: Asset[]
  warnings: string[]
}
export type ReadContext = {
  job: string
  owner: string
  tab: number
  signal: AbortSignal
  progress(text: string): void
}
export type Source = Rule & {
  sampleUrl?: string
  inputLabel?: string
  placeholder?: string
  description?: string
  match(url: string): boolean
  normalize(url: string): { id: string, url: string } | null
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
  inspect(ctx: Editor | null, presentation?: 'markdown' | 'inline', fallbackInline?: boolean): object
}
