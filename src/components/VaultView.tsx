import { useEffect, useMemo, useState } from 'react'
import { Search, Trash2, FileText, HardDrive, X, FolderOpen, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfStore } from '../store'
import {
  listVault, searchVaultWithSnippets, removeFromVault, clearVault,
  vaultUsage, type VaultEntry, type VaultMatch
} from '../services/vault'
import { formatBytes } from '../services/fileHelpers'
import { EmptyState } from './common/EmptyState'

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function VaultView() {
  const addFiles = usePdfStore((s) => s.add)
  const setTool = usePdfStore((s) => s.setTool)

  const [matches, setMatches] = useState<VaultMatch[]>([])
  const [usage, setUsage] = useState({ count: 0, bytes: 0 })
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)

  async function refresh(q = query) {
    setLoading(true)
    try {
      setMatches(await searchVaultWithSnippets(q))
      setUsage(await vaultUsage())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh('') /* eslint-disable-next-line */ }, [])

  // Search as you type, without waiting for a submit.
  useEffect(() => {
    const t = setTimeout(() => { void refresh(query) }, 180)
    return () => clearTimeout(t)
  }, [query])

  async function reopen(entry: VaultEntry) {
    if (!entry.hasBytes || !entry.bytes) {
      toast.error('That file is too large to keep on device. Add it again to work with it.')
      return
    }
    const bytes = new Uint8Array(entry.bytes)
    const file = new File([bytes as BlobPart], entry.name, { type: 'application/pdf' })
    addFiles([{
      id: crypto.randomUUID(),
      file,
      name: entry.name,
      pages: entry.pages,
      size: bytes.byteLength,
      status: 'ready',
      bytes
    } as never])
    setTool('dashboard')
    toast.success(`${entry.name} is open.`)
  }

  const empty = useMemo(() => !loading && matches.length === 0, [loading, matches])

  return (
    <div className="vaultView">
      <div className="vaultInner">
        <div className="vaultHeader">
          <h2>Your Vault</h2>
          <p>
            Everything you have opened, indexed so you can search it. Nothing is uploaded —
            these files never leave this browser.
          </p>
          {/*
            Said plainly rather than left implied. "Stored on this device" reads as
            "protected", and it is not: the bytes sit unencrypted in this browser's
            own storage, so anything that can read this profile — another person on
            the machine, a backup, a stolen laptop — can read the files too. That is
            a fine trade for a searchable history of your own documents, and an
            unreasonable one for anything sensitive, so it says which is which.
          */}
          <p className="vaultNote">
            <ShieldAlert size={14} />
            <span>
              Kept unencrypted in this browser&rsquo;s storage. If a file matters, protect it
              with a password before you put it here — anyone who can use this browser
              profile can open these without a prompt.
            </span>
          </p>
        </div>

        <div className="vaultSearch">
          <Search size={18} />
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search text inside your PDFs — try an amount, a name or a date"
            aria-label="Search your vault"
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label="Clear search" className="vaultClear">
              <X size={16} />
            </button>
          )}
        </div>

        <div className="vaultMeta">
          <span><HardDrive size={14} /> {usage.count} file{usage.count === 1 ? '' : 's'} · {formatBytes(usage.bytes)} kept on this device</span>
          {usage.count > 0 && (
            <button
              className="vaultDanger"
              onClick={async () => {
                if (!confirm('Delete everything in your Vault? The files on your device are not affected.')) return
                await clearVault()
                await refresh('')
                toast.success('Vault cleared.')
              }}
            >
              Clear vault
            </button>
          )}
        </div>

        {empty && (
          <p className="vaultEmpty">
            {query
              ? `Nothing in your Vault matches “${query}”.`
              : 'Your Vault is empty. Open a PDF with any tool and it will be indexed here automatically.'}
          </p>
        )}

        <ul className="vaultList">
          {matches.map(({ entry, snippet }) => (
            <li key={entry.id} className="vaultItem">
              <div className="vaultItemIcon"><FileText size={18} /></div>
              <div className="vaultItemBody">
                <strong>{entry.name}</strong>
                <div className="vaultItemMeta">
                  {entry.pages} page{entry.pages === 1 ? '' : 's'} · {formatBytes(entry.size)} · {formatDate(entry.addedAt)}
                  {entry.source ? ` · via ${entry.source}` : ''}
                  {entry.hasBytes ? '' : ' · not kept on device'}
                </div>
                {snippet && <p className="vaultSnippet">…{snippet}…</p>}
                {entry.text === '' && <p className="vaultSnippet">No text layer — this is a scan, so only the file name is searchable.</p>}
              </div>
              <div className="vaultItemActions">
                <button
                  onClick={() => void reopen(entry)}
                  disabled={!entry.hasBytes}
                  title={entry.hasBytes ? 'Open this file' : 'Too large to keep on device'}
                >
                  <FolderOpen size={16} /> Open
                </button>
                <button
                  className="vaultDanger"
                  onClick={async () => { await removeFromVault(entry.id); await refresh() }}
                  aria-label={`Remove ${entry.name} from the Vault`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>

        {matches.length === 0 && !loading && usage.count === 0 && (
          <EmptyState title="Your Vault" description="A private, searchable history of the files you have opened." compact />
        )}
      </div>
    </div>
  )
}
