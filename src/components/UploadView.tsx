import { useRef, useState } from 'react'
import {
  CheckCircle2,
  Download,
  FilePlus2,
  FileUp,
  Link2,
  Loader2,
  Upload,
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
import { formatBytes, parseSizeToBytes, triggerBinaryDownload } from '../utils/format'

type UploadMode = 'file' | 'create' | 'magnet'

interface UploadViewProps {
  onPublish: (payload: CreateTorrentPayload) => Promise<void>
  onCancel: () => void
  onNotify: (msg: string) => void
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
  const [error, setError] = useState('')

  // Upload .torrent state
  const [parsedUpload, setParsedUpload] = useState<BrowserParsedTorrent | null>(null)
  const [parseFileName, setParseFileName] = useState('')
  const torrentInputRef = useRef<HTMLInputElement>(null)

  // Create .torrent from local files state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [trackerText, setTrackerText] = useState(PUBLIC_TRACKERS.join('\n'))
  const [hashing, setHashing] = useState(false)
  const [hashProgress, setHashProgress] = useState(0)
  const [createdBytes, setCreatedBytes] = useState<Uint8Array | null>(null)
  const [createdParsed, setCreatedParsed] = useState<BrowserParsedTorrent | null>(null)
  const localFilesInputRef = useRef<HTMLInputElement>(null)

  // Magnet state
  const [magnetInput, setMagnetInput] = useState('')
  const [magnetSize, setMagnetSize] = useState('')
  const [parsedMagnet, setParsedMagnet] = useState<{
    infoHash: string
    name?: string
    trackers: string[]
    exactLength?: number
  } | null>(null)

  const handleTorrentFilePick = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      if (file.size > 1_200_000) {
        setError('.torrent file must be smaller than 1.2 MB.')
        return
      }
      const buf = await file.arrayBuffer()
      const parsed = await parseTorrentFile(buf)
      setParsedUpload(parsed)
      setParseFileName(file.name)
      if (!title.trim()) setTitle(parsed.name)
      onNotify(`Parsed ${parsed.name} (${parsed.files.length} file${parsed.files.length === 1 ? '' : 's'})`)
    } catch (err) {
      setParsedUpload(null)
      setParseFileName('')
      setError(err instanceof Error ? err.message : 'Unable to parse .torrent file')
    }
  }

  const handleLocalFilesPick = (list: FileList | null) => {
    if (!list || list.length === 0) return
    setSelectedFiles(Array.from(list))
    setCreatedBytes(null)
    setCreatedParsed(null)
    setHashProgress(0)
    setError('')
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
      setError('Select at least one local file to build a .torrent file.')
      return
    }
    setError('')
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
      onNotify('Real .torrent file created — download it to seed in your client')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to hash files')
    } finally {
      setHashing(false)
    }
  }

  const handleMagnetChange = (val: string) => {
    setMagnetInput(val)
    setError('')
    if (!val.trim()) {
      setParsedMagnet(null)
      return
    }
    try {
      const p = parseMagnetUriClient(val)
      setParsedMagnet(p)
      if (!title.trim() && p.name) setTitle(p.name)
      if (!magnetSize.trim() && p.exactLength) setMagnetSize(formatBytes(p.exactLength))
    } catch {
      setParsedMagnet(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (description.trim().length < 6) {
      setError('Add a short description (at least 6 characters).')
      return
    }

    const subtags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)

    let payload: CreateTorrentPayload

    if (mode === 'file') {
      if (!parsedUpload) {
        setError('Upload a valid .torrent file first.')
        return
      }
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
    } else if (mode === 'create') {
      if (!createdParsed) {
        setError('Click "Build .torrent file" first to hash your selected files.')
        return
      }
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
    } else {
      if (!parsedMagnet) {
        setError('Paste a valid magnet:?xt=urn:btih:... URI.')
        return
      }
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
    }

    setSubmitting(true)
    try {
      await onPublish(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="anim-rise-in mx-auto max-w-[760px] space-y-5">
      <div>
        <h1 className="text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
          Upload or create torrent
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Upload a real `.torrent` binary, hash local files into a new BEP-3 `.torrent` right in your browser, or index a real Magnet URI.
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
                setError('')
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
        {/* Mode 1: Real .torrent File Upload */}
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
              className="ui-interactive flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-deep)]/60 px-4 py-7 text-center hover:border-[var(--accent)]"
            >
              <FileUp size={22} strokeWidth={1.5} className="text-[var(--accent)]" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">
                {parseFileName || 'Choose a .torrent file'}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                Max 1.2 MB · Parsed locally with exact SHA-1 infohash
              </span>
            </button>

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

        {/* Mode 2: Create Real .torrent From Local Files */}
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
              className="ui-interactive flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-deep)]/60 px-4 py-6 text-center hover:border-[var(--accent)]"
            >
              <FilePlus2 size={22} strokeWidth={1.5} className="text-[var(--accent)]" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'} selected (${formatBytes(selectedFiles.reduce((s, f) => s + f.size, 0))})`
                  : 'Select local file(s) to share via BitTorrent'}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                Files stay on your device — only SHA-1 piece hashes are put into the .torrent
              </span>
            </button>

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
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-2.5 font-mono text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={hashing || selectedFiles.length === 0}
                onClick={handleGenerateTorrent}
                className="ui-interactive inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-4 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
              >
                {hashing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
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
                <span className="text-[var(--seeders)] font-medium">Ready: </span>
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

        {/* Mode 3: Real Magnet URI */}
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
                onChange={(e) => handleMagnetChange(e.target.value)}
                placeholder="magnet:?xt=urn:btih:..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 font-mono text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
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
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 font-mono text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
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
              placeholder="Auto-filled from .torrent or magnet"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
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
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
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
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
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
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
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
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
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
            onChange={(e) => {
              setDescription(e.target.value)
              if (error) setError('')
            }}
            placeholder="Describe the contents, source, or checksum verification"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-[var(--leechers)]/40 bg-[var(--leechers-soft)] px-3.5 py-2.5 text-[13px] text-[var(--leechers)]">
            {error}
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
            className="ui-interactive inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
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
