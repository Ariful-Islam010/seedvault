import { useRef, useState } from 'react'
import {
  CheckCircle2,
  Download,
  FilePlus2,
  FileUp,
  Link2,
  Loader2,
  Upload,
  X,
} from 'lucide-react'
import type { Category } from '../types'
import { CATEGORIES, PUBLIC_TRACKERS } from '../data/torrents'
import {
  createTorrentFromFiles,
  parseMagnetUriClient,
  parseTorrentFile,
  type BrowserParsedTorrent,
} from '../utils/bencode'
import type { CreateTorrentPayload } from '../utils/api'
import type { ToastTone } from './Toast'
import { formatBytes, parseSizeToBytes, triggerBinaryDownload } from '../utils/format'

type UploadMode = 'file' | 'create' | 'magnet'

interface UploadViewProps {
  onPublish: (payload: CreateTorrentPayload) => Promise<void>
  onCancel: () => void
  onNotify: (msg: string, tone?: ToastTone) => void
}

export function UploadView({ onPublish, onCancel, onNotify }: UploadViewProps) {
  const [mode, setMode] = useState<UploadMode>('file')
  const [category, setCategory] = useState<Category>('Linux & OS')
  const [title, setTitle] = useState('')
  const [license, setLicense] = useState('Open Source / CC')
  const [uploader, setUploader] = useState('')
  const [tagsInput, setTagsInput] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')

  // Upload .torrent state
  const [parsedUpload, setParsedUpload] = useState<BrowserParsedTorrent | null>(null)
  const [parseFileName, setParseFileName] = useState('')
  const [draggingTorrent, setDraggingTorrent] = useState(false)
  const torrentInputRef = useRef<HTMLInputElement>(null)

  // Create .torrent from local files state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [draggingLocal, setDraggingLocal] = useState(false)
  const [trackerText, setTrackerText] = useState(PUBLIC_TRACKERS.join('\n'))
  const [hashing, setHashing] = useState(false)
  const [hashProgress, setHashProgress] = useState(0)
  const [createdBytes, setCreatedBytes] = useState<Uint8Array | null>(null)
  const [createdParsed, setCreatedParsed] = useState<BrowserParsedTorrent | null>(null)
  const localFilesInputRef = useRef<HTMLInputElement>(null)

  // Magnet state
  const [magnetInput, setMagnetInput] = useState('')
  const [magnetSize, setMagnetSize] = useState('')
  const [magnetLiveError, setMagnetLiveError] = useState('')
  const [parsedMagnet, setParsedMagnet] = useState<{
    infoHash: string
    name?: string
    trackers: string[]
    exactLength?: number
  } | null>(null)

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const handleTorrentFilePick = async (file: File | undefined) => {
    if (!file) return
    setFormError('')
    clearFieldError('source')
    try {
      if (file.size > 1_200_000) {
        setFieldErrors((p) => ({ ...p, source: '.torrent file must be smaller than 1.2 MB.' }))
        return
      }
      const buf = await file.arrayBuffer()
      const parsed = await parseTorrentFile(buf)
      setParsedUpload(parsed)
      setParseFileName(file.name)
      if (!title.trim()) setTitle(parsed.name)
      onNotify(
        `Parsed ${parsed.name} (${parsed.files.length} file${parsed.files.length === 1 ? '' : 's'})`,
        'success',
      )
    } catch (err) {
      setParsedUpload(null)
      setParseFileName('')
      setFieldErrors((p) => ({
        ...p,
        source: err instanceof Error ? err.message : 'Unable to parse .torrent file',
      }))
    }
  }

  const handleLocalFilesPick = (list: FileList | null) => {
    if (!list || list.length === 0) return
    setSelectedFiles(Array.from(list))
    setCreatedBytes(null)
    setCreatedParsed(null)
    setHashProgress(0)
    setFormError('')
    clearFieldError('source')
    if (!title.trim()) {
      setTitle(
        list.length === 1
          ? list[0].name
          : `${list[0].name.replace(/\.[^.]+$/, '')} (${list.length} files)`,
      )
    }
  }

  const handleGenerateTorrent = async () => {
    if (selectedFiles.length === 0) {
      setFieldErrors((p) => ({ ...p, source: 'Select at least one local file to build a .torrent file.' }))
      return
    }
    setFormError('')
    clearFieldError('source')
    setHashing(true)
    setHashProgress(0)
    try {
      const trackers = trackerText
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean)
      const { torrentBytes, parsed } = await createTorrentFromFiles(selectedFiles, {
        name: title.trim() || undefined,
        trackers,
        comment: description.trim() || undefined,
        onProgress: setHashProgress,
      })
      setCreatedBytes(torrentBytes)
      setCreatedParsed(parsed)
      if (!title.trim()) setTitle(parsed.name)
      onNotify('Real .torrent file created — download it to seed in your client', 'success')
    } catch (err) {
      setFieldErrors((p) => ({
        ...p,
        source: err instanceof Error ? err.message : 'Failed to hash files',
      }))
    } finally {
      setHashing(false)
    }
  }

  const handleMagnetChange = (val: string) => {
    setMagnetInput(val)
    setFormError('')
    clearFieldError('magnet')
    if (!val.trim()) {
      setParsedMagnet(null)
      setMagnetLiveError('')
      return
    }
    try {
      const p = parseMagnetUriClient(val)
      setParsedMagnet(p)
      setMagnetLiveError('')
      if (!title.trim() && p.name) setTitle(p.name)
      if (!magnetSize.trim() && p.exactLength) setMagnetSize(formatBytes(p.exactLength))
    } catch (err) {
      setParsedMagnet(null)
      setMagnetLiveError(
        err instanceof Error ? err.message : 'Paste a valid magnet:?xt=urn:btih:... URI.',
      )
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    const nextErrors: Record<string, string> = {}

    if (mode === 'file' && !parsedUpload) {
      nextErrors.source = 'Upload a valid .torrent file first.'
    } else if (mode === 'create' && !createdParsed) {
      nextErrors.source = 'Click "Build .torrent file" first to hash your selected files.'
    } else if (mode === 'magnet' && !parsedMagnet) {
      nextErrors.magnet = magnetLiveError || 'Paste a valid magnet:?xt=urn:btih:... URI.'
    }

    if (description.trim().length < 6) {
      nextErrors.description = 'Add a short description (at least 6 characters).'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }
    setFieldErrors({})

    const subtags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)

    let payload: CreateTorrentPayload
    if (mode === 'file' && parsedUpload) {
      payload = {
        torrentBase64: parsedUpload.rawBase64,
        title: title.trim() || parsedUpload.name,
        category,
        subtags: subtags.length > 0 ? subtags : ['.torrent'],
        uploader: uploader.trim() || undefined,
        license: license.trim() || undefined,
        description: description.trim(),
        sourceType: 'uploaded',
      }
    } else if (mode === 'create' && createdParsed) {
      payload = {
        torrentBase64: createdParsed.rawBase64,
        title: title.trim() || createdParsed.name,
        category,
        subtags: subtags.length > 0 ? subtags : ['Created', '.torrent'],
        uploader: uploader.trim() || undefined,
        license: license.trim() || undefined,
        description: description.trim(),
        sourceType: 'created',
      }
    } else if (parsedMagnet) {
      const bytes = magnetSize.trim() ? parseSizeToBytes(magnetSize) : parsedMagnet.exactLength ?? 0
      payload = {
        magnetUri: magnetInput.trim(),
        title: title.trim() || parsedMagnet.name || parsedMagnet.infoHash,
        category,
        sizeBytes: bytes > 0 ? bytes : undefined,
        sizeLabel: magnetSize.trim() ? magnetSize.trim().toUpperCase() : undefined,
        subtags: subtags.length > 0 ? subtags : ['Magnet'],
        uploader: uploader.trim() || undefined,
        license: license.trim() || undefined,
        description: description.trim(),
        sourceType: 'magnet',
      }
    } else {
      return
    }

    setSubmitting(true)
    try {
      await onPublish(payload)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Publish failed')
    } finally {
      setSubmitting(false)
    }
  }

  const magnetErrorText = fieldErrors.magnet || magnetLiveError

  return (
    <section className="anim-rise-in mx-auto max-w-[760px] space-y-5">
      <div>
        <h1 className="text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
          Upload or create torrent
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Upload a real .torrent binary, hash local files into a new BEP-3 .torrent in your browser, or index a real Magnet URI.
        </p>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Upload method"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {(
          [
            { id: 'file', label: 'Upload .torrent', icon: FileUp },
            { id: 'create', label: 'Create from files', icon: FilePlus2 },
            { id: 'magnet', label: 'Add Magnet URI', icon: Link2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon
          const active = mode === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMode(tab.id)
                setFieldErrors({})
                setFormError('')
              }}
              className={`ui-interactive flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-medium ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4 sm:p-6"
      >
        {/* Mode 1: Real .torrent File Upload with Drag & Drop */}
        {mode === 'file' && (
          <div className="space-y-3">
            <input
              ref={torrentInputRef}
              type="file"
              accept=".torrent,application/x-bittorrent"
              className="hidden"
              onChange={(e) => handleTorrentFilePick(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => torrentInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDraggingTorrent(true)
              }}
              onDragLeave={() => setDraggingTorrent(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDraggingTorrent(false)
                handleTorrentFilePick(e.dataTransfer.files?.[0])
              }}
              className={`ui-interactive flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center ${
                draggingTorrent
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : fieldErrors.source
                    ? 'border-[var(--leechers)] bg-[var(--leechers-soft)]/50'
                    : 'border-[var(--border-strong)] bg-[var(--bg-deep)]/60 hover:border-[var(--accent)]'
              }`}
            >
              <FileUp size={22} strokeWidth={1.5} className="text-[var(--accent)]" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">
                {parseFileName || (draggingTorrent ? 'Drop .torrent file here' : 'Drop or choose a .torrent file')}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                Max 1.2 MB · Parsed locally with exact SHA-1 infohash
              </span>
            </button>

            {fieldErrors.source && (
              <p className="text-[12px] text-[var(--leechers)]">{fieldErrors.source}</p>
            )}

            {parsedUpload && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-deep)]/70 p-3.5 text-[12px]">
                <div className="flex items-center gap-1.5 font-medium text-[var(--seeders)]">
                  <CheckCircle2 size={14} strokeWidth={1.8} />
                  <span>Valid BEP-3 .torrent parsed</span>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <span className="text-[var(--text-muted)]">InfoHash: </span>
                    <code className="break-all font-mono text-[var(--text-primary)]">
                      {parsedUpload.infoHash}
                    </code>
                  </div>
                  <div className="font-mono text-[var(--text-secondary)]">
                    {parsedUpload.sizeLabel} · {parsedUpload.files.length} file
                    {parsedUpload.files.length === 1 ? '' : 's'} · {parsedUpload.pieceCount} pieces
                  </div>
                </div>
                <div className="mt-1 font-mono text-[var(--text-muted)]">
                  {parsedUpload.trackers.length} tracker
                  {parsedUpload.trackers.length === 1 ? '' : 's'} embedded
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Create Real .torrent From Local Files with Drag & Drop + Progress Bar */}
        {mode === 'create' && (
          <div className="space-y-3">
            <input
              ref={localFilesInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleLocalFilesPick(e.target.files)}
            />
            <button
              type="button"
              onClick={() => localFilesInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDraggingLocal(true)
              }}
              onDragLeave={() => setDraggingLocal(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDraggingLocal(false)
                handleLocalFilesPick(e.dataTransfer.files)
              }}
              className={`ui-interactive flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center ${
                draggingLocal
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : fieldErrors.source
                    ? 'border-[var(--leechers)] bg-[var(--leechers-soft)]/50'
                    : 'border-[var(--border-strong)] bg-[var(--bg-deep)]/60 hover:border-[var(--accent)]'
              }`}
            >
              <FilePlus2 size={22} strokeWidth={1.5} className="text-[var(--accent)]" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'} selected (${formatBytes(selectedFiles.reduce((s, f) => s + f.size, 0))})`
                  : draggingLocal
                    ? 'Drop file(s) here'
                    : 'Drop or select local file(s)'}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                Files stay on your device — only SHA-1 piece hashes go into the .torrent
              </span>
            </button>

            {selectedFiles.length > 0 && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-deep)]/50 p-3">
                <div className="mb-1.5 flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Selected files ({selectedFiles.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFiles([])
                      setCreatedBytes(null)
                      setCreatedParsed(null)
                      setHashProgress(0)
                    }}
                    className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X size={12} strokeWidth={1.7} />
                    Clear
                  </button>
                </div>
                <ul className="max-h-28 space-y-1 overflow-y-auto font-mono text-[11px] text-[var(--text-muted)]">
                  {selectedFiles.slice(0, 8).map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex justify-between gap-2">
                      <span className="truncate text-[var(--text-secondary)]">{f.name}</span>
                      <span className="shrink-0">{formatBytes(f.size)}</span>
                    </li>
                  ))}
                  {selectedFiles.length > 8 && (
                    <li>…and {selectedFiles.length - 8} more</li>
                  )}
                </ul>
              </div>
            )}

            {fieldErrors.source && (
              <p className="text-[12px] text-[var(--leechers)]">{fieldErrors.source}</p>
            )}

            <div>
              <label
                htmlFor="create-trackers"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Trackers (one URL per line)
              </label>
              <textarea
                id="create-trackers"
                rows={3}
                value={trackerText}
                onChange={(e) => setTrackerText(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-2.5 font-mono text-[13px] text-[var(--text-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
              />
            </div>

            {hashing && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[12px] font-mono text-[var(--text-secondary)]">
                  <span>Hashing SHA-1 pieces…</span>
                  <span>{hashProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
                    style={{ width: `${hashProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={hashing || selectedFiles.length === 0}
                onClick={handleGenerateTorrent}
                className="ui-interactive inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-4 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {hashing ? (
                  <>
                    <Loader2 size={15} className="shrink-0 animate-spin" />
                    <span>Hashing {hashProgress}%</span>
                  </>
                ) : (
                  <span>Build .torrent file</span>
                )}
              </button>

              {createdBytes && createdParsed && (
                <button
                  type="button"
                  onClick={() =>
                    triggerBinaryDownload(
                      createdBytes,
                      `${(title.trim() || createdParsed.name).toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}.torrent`,
                    )
                  }
                  className="ui-interactive inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--seeders)]/40 bg-[var(--seeders-soft)] px-4 text-[13px] font-medium text-[var(--seeders)]"
                >
                  <Download size={15} strokeWidth={1.6} />
                  <span>Download .torrent to seed</span>
                </button>
              )}
            </div>

            {createdParsed && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-deep)]/70 p-3 text-[12px]">
                <span className="font-medium text-[var(--seeders)]">Ready: </span>
                <code className="break-all font-mono text-[var(--text-primary)]">
                  {createdParsed.infoHash}
                </code>
                <span className="ml-2 font-mono text-[var(--text-muted)]">
                  ({createdParsed.pieceCount} pieces · {createdParsed.sizeLabel})
                </span>
              </div>
            )}
          </div>
        )}

        {/* Mode 3: Real Magnet URI with immediate inline validation */}
        {mode === 'magnet' && (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="up-magnet"
                className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Magnet URI
              </label>
              <textarea
                id="up-magnet"
                rows={3}
                value={magnetInput}
                aria-invalid={Boolean(magnetErrorText)}
                aria-describedby={magnetErrorText ? 'up-magnet-error' : undefined}
                onChange={(e) => handleMagnetChange(e.target.value)}
                placeholder="magnet:?xt=urn:btih:..."
                className={`w-full rounded-lg border bg-[var(--bg-raised)] p-3 font-mono text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 ${
                  magnetErrorText
                    ? 'border-[var(--leechers)] focus-visible:border-[var(--leechers)] focus-visible:ring-[var(--leechers)]/30'
                    : 'border-[var(--border-hairline)] focus-visible:border-[var(--accent)] focus-visible:ring-[var(--accent)]/35'
                }`}
              />
              {magnetErrorText && (
                <p id="up-magnet-error" className="mt-1 text-[12px] text-[var(--leechers)]">
                  {magnetErrorText}
                </p>
              )}
            </div>

            {parsedMagnet && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-deep)]/70 p-3 text-[12px]">
                <div className="flex items-center gap-1.5 font-medium text-[var(--seeders)]">
                  <CheckCircle2 size={14} strokeWidth={1.8} />
                  <span>Valid infohash detected</span>
                </div>
                <code className="mt-1 block break-all font-mono text-[var(--text-primary)]">
                  {parsedMagnet.infoHash}
                </code>
                <div className="mt-1 font-mono text-[var(--text-muted)]">
                  {parsedMagnet.trackers.length} tracker
                  {parsedMagnet.trackers.length === 1 ? '' : 's'} extracted
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="up-magnet-size"
                className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Approximate size (optional)
              </label>
              <input
                id="up-magnet-size"
                type="text"
                value={magnetSize}
                onChange={(e) => setMagnetSize(e.target.value)}
                placeholder="e.g. 1.4 GB"
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 font-mono text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px]"
              />
            </div>
          </div>
        )}

        {/* Shared Metadata Fields */}
        <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="up-title"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Display title
            </label>
            <input
              id="up-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-filled on parse"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="up-category"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Category
            </label>
            <select
              id="up-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="up-tags"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Tags
            </label>
            <input
              id="up-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="ISO, LTS, CC-BY"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="up-license"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              License
            </label>
            <input
              id="up-license"
              type="text"
              value={license}
              onChange={(e) => setLicense(e.target.value)}
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="up-uploader"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Uploader handle
            </label>
            <input
              id="up-uploader"
              type="text"
              value={uploader}
              onChange={(e) => setUploader(e.target.value)}
              placeholder="anonymous"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="up-desc"
            className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
          >
            Description
          </label>
          <textarea
            id="up-desc"
            rows={3}
            value={description}
            aria-invalid={Boolean(fieldErrors.description)}
            aria-describedby={fieldErrors.description ? 'up-desc-error' : undefined}
            onChange={(e) => {
              setDescription(e.target.value)
              clearFieldError('description')
              if (formError) setFormError('')
            }}
            placeholder="Contents, source, or checksum notes"
            className={`w-full rounded-lg border bg-[var(--bg-raised)] p-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 sm:text-[14px] ${
              fieldErrors.description
                ? 'border-[var(--leechers)] focus-visible:border-[var(--leechers)] focus-visible:ring-[var(--leechers)]/30'
                : 'border-[var(--border-hairline)] focus-visible:border-[var(--accent)] focus-visible:ring-[var(--accent)]/35'
            }`}
          />
          {fieldErrors.description && (
            <p id="up-desc-error" className="mt-1 text-[12px] text-[var(--leechers)]">
              {fieldErrors.description}
            </p>
          )}
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--leechers)]/40 bg-[var(--leechers-soft)] px-3.5 py-2.5 text-[13px] text-[var(--leechers)]"
          >
            {formError}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="ui-interactive inline-flex h-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-5 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || hashing}
            className="ui-interactive inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="shrink-0 animate-spin" />
                <span>Publishing…</span>
              </>
            ) : (
              <>
                <Upload size={16} strokeWidth={1.7} />
                <span>Publish to SeedVault</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  )
}
