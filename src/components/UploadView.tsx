import { useState } from 'react'
import { ShieldCheck, Upload } from 'lucide-react'
import type { Category, TorrentEntry } from '../types'
import { CATEGORIES, PUBLIC_TRACKERS } from '../data/torrents'
import { buildMagnetUri, parseSizeToBytes } from '../utils/format'

interface UploadViewProps {
  onPublish: (entry: TorrentEntry) => void
  onCancel: () => void
}

function generateHash(): string {
  const chars = '0123456789abcdef'
  let out = ''
  for (let i = 0; i < 40; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

export function UploadView({ onPublish, onCancel }: UploadViewProps) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('Linux & OS')
  const [sizeInput, setSizeInput] = useState('')
  const [license, setLicense] = useState('CC BY 4.0 / Open Source')
  const [infoHash, setInfoHash] = useState('')
  const [tagsInput, setTagsInput] = useState('ISO, SHA256')
  const [uploader, setUploader] = useState('')
  const [freeleech, setFreeleech] = useState(true)
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const nextErrors: Record<string, string> = {}

    if (title.trim().length < 4) {
      nextErrors.title = 'Provide a descriptive title (at least 4 characters).'
    }

    const parsedBytes = parseSizeToBytes(sizeInput)
    if (!sizeInput.trim() || parsedBytes === 0) {
      nextErrors.size = 'Enter size with unit, e.g. 2.4 GB or 850 MB.'
    }

    const cleanHash = infoHash.trim().toLowerCase()
    if (cleanHash && !/^[a-f0-9]{40}$/.test(cleanHash)) {
      nextErrors.infoHash = 'SHA-1 infohash must be exactly 40 hexadecimal characters.'
    }

    if (description.trim().length < 12) {
      nextErrors.description = 'Add a short description (at least 12 characters).'
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    const finalHash = cleanHash || generateHash()
    const subtags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)

    const entry: TorrentEntry = {
      id: `local-${Date.now()}`,
      title: title.trim(),
      category,
      subtags: subtags.length > 0 ? subtags : ['OSS'],
      verified: false,
      freeleech,
      sizeBytes: parsedBytes,
      sizeLabel: sizeInput.trim().toUpperCase(),
      seeders: 1,
      leechers: 0,
      completed: 0,
      uploadedAt: 'Just now',
      uploadedIso: new Date().toISOString(),
      uploader: uploader.trim() || 'you_local',
      uploaderTrust: 'Member',
      infoHash: finalHash,
      magnetUri: buildMagnetUri(finalHash, title.trim(), PUBLIC_TRACKERS),
      license: license.trim() || 'Open Source',
      description: description.trim(),
      files: [
        {
          path: `${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42)}.archive`,
          size: sizeInput.trim().toUpperCase(),
        },
        { path: 'SHA256SUMS', size: '128 B' },
      ],
      trackers: PUBLIC_TRACKERS,
      comments: [],
      trendingScore: 60,
      speedMbps: 12.5,
      peerActivity: [10, 12, 15, 18, 22, 26, 28, 30, 34, 38, 42, 46],
    }

    onPublish(entry)
  }

  return (
    <section className="anim-rise-in mx-auto max-w-[720px] space-y-5">
      <div>
        <h1 className="text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
          Upload torrent
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Index an open-source, Creative Commons, or public-domain release directly into the local catalog.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4 sm:p-6"
      >
        <div>
          <label
            htmlFor="up-title"
            className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
          >
            Release title
          </label>
          <input
            id="up-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setErrors((p) => ({ ...p, title: '' }))
            }}
            placeholder="e.g. Alpine Linux 3.21.2 Standard (x86_64)"
            className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
          />
          {errors.title && (
            <p className="mt-1 text-[12px] text-[var(--leechers)]">{errors.title}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

          <div>
            <label
              htmlFor="up-size"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Total size
            </label>
            <input
              id="up-size"
              type="text"
              value={sizeInput}
              onChange={(e) => {
                setSizeInput(e.target.value)
                setErrors((p) => ({ ...p, size: '' }))
              }}
              placeholder="e.g. 2.4 GB"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 font-mono text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
            />
            {errors.size && (
              <p className="mt-1 text-[12px] text-[var(--leechers)]">{errors.size}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="up-hash"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              SHA-1 InfoHash (optional)
            </label>
            <input
              id="up-hash"
              type="text"
              value={infoHash}
              onChange={(e) => {
                setInfoHash(e.target.value)
                setErrors((p) => ({ ...p, infoHash: '' }))
              }}
              placeholder="Auto-generated if blank"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 font-mono text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
            />
            {errors.infoHash && (
              <p className="mt-1 text-[12px] text-[var(--leechers)]">{errors.infoHash}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="up-tags"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Technical tags
            </label>
            <input
              id="up-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="ISO, SHA256, LTS"
              className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              placeholder="mirror_node"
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
            rows={4}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              setErrors((p) => ({ ...p, description: '' }))
            }}
            placeholder="Summarize contents, source URL, and checksum verification steps"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
          />
          {errors.description && (
            <p className="mt-1 text-[12px] text-[var(--leechers)]">{errors.description}</p>
          )}
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5 text-[14px] text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={freeleech}
            onChange={(e) => setFreeleech(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Mark as Freeleech (zero ratio impact on downloaders)</span>
        </label>

        <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-deep)]/60 p-3 text-[12px] text-[var(--text-secondary)]">
          <ShieldCheck
            size={16}
            strokeWidth={1.5}
            className="mt-0.5 shrink-0 text-[var(--verified)]"
            aria-hidden="true"
          />
          <span>
            Entries published here are stored in browser state for demonstration. SeedVault indexes only legal, open-source, and public-domain content.
          </span>
        </div>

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
            className="ui-interactive inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            <Upload size={16} strokeWidth={1.7} />
            <span>Publish torrent</span>
          </button>
        </div>
      </form>
    </section>
  )
}
