import { describe, it, expect, beforeEach } from 'vitest'
import {
  addToVault, listVault, searchVault, searchVaultWithSnippets,
  removeFromVault, clearVault, vaultUsage, extractText, VAULT_KEEP_BYTES
} from './vault'
import type { PdfFile } from '../types'

function fakeFile(name: string, pages = 2, size = 1024): PdfFile {
  const bytes = new Uint8Array(size)
  return {
    id: 'f', name, pages, size, status: 'ready',
    file: new File([bytes as BlobPart], name, { type: 'application/pdf' }),
    bytes
  } as unknown as PdfFile
}

beforeEach(async () => {
  await clearVault()
})

describe('vault storage', () => {
  it('stores and lists an entry', async () => {
    await addToVault(fakeFile('invoice.pdf'), { text: 'TOTAL 4200 GBP', source: 'Compress PDF' })
    const all = await listVault()
    expect(all).toHaveLength(1)
    expect(all[0].name).toBe('invoice.pdf')
    expect(all[0].source).toBe('Compress PDF')
  })

  it('newest entries come first', async () => {
    await addToVault(fakeFile('a.pdf'), { text: 'first' })
    await new Promise((r) => setTimeout(r, 5))
    await addToVault(fakeFile('b.pdf'), { text: 'second' })
    const all = await listVault()
    expect(all[0].name).toBe('b.pdf')
  })

  it('removes an entry', async () => {
    const e = await addToVault(fakeFile('gone.pdf'), { text: 'x' })
    await removeFromVault(e.id)
    expect(await listVault()).toHaveLength(0)
  })

  it('clears everything', async () => {
    await addToVault(fakeFile('a.pdf'), { text: 'a' })
    await addToVault(fakeFile('b.pdf'), { text: 'b' })
    await clearVault()
    expect(await listVault()).toHaveLength(0)
  })
})

describe('vault search', () => {
  beforeEach(async () => {
    await addToVault(fakeFile('invoice-march.pdf'), {
      text: 'acme limited total 4200 gbp due 30 march', source: 'Compress PDF'
    })
    await addToVault(fakeFile('contract.pdf'), {
      text: 'this agreement shall commence on 1 january', source: 'Protect PDF'
    })
    await addToVault(fakeFile('scan.pdf'), { text: '' })
  })

  it('finds entries by text, case-insensitively', async () => {
    const r = await searchVault('ACME')
    expect(r.map((e) => e.name)).toEqual(['invoice-march.pdf'])
  })

  it('finds entries by filename', async () => {
    const r = await searchVault('contract')
    expect(r.map((e) => e.name)).toEqual(['contract.pdf'])
  })

  it('finds by an amount', async () => {
    expect(await searchVault('4200')).toHaveLength(1)
  })

  it('returns everything for an empty query', async () => {
    expect(await searchVault('')).toHaveLength(3)
  })

  it('returns nothing for a query that does not match', async () => {
    expect(await searchVault('zzzz-nothing')).toHaveLength(0)
  })

  it('produces a readable snippet around the match', async () => {
    const [m] = await searchVaultWithSnippets('4200')
    expect(m.snippet).toContain('4200')
    expect(m.snippet.length).toBeLessThan(200)
  })

  it('handles an entry with no text', async () => {
    const r = await searchVault('scan')
    expect(r).toHaveLength(1)
  })
})

describe('vault size limits', () => {
  it('does not keep bytes for a file over the keep limit, but still records it', async () => {
    const big = fakeFile('huge.pdf', 5, VAULT_KEEP_BYTES + 1)
    const e = await addToVault(big, { text: 'big file' })
    expect(e.hasBytes).toBe(false)
    expect(e.bytes).toBeUndefined()
    // It is still findable, which is the point of keeping the text.
    expect(await searchVault('big file')).toHaveLength(1)
  })

  it('keeps bytes for a small file so it can be reopened', async () => {
    const e = await addToVault(fakeFile('small.pdf', 1, 2048), { text: 'tiny' })
    expect(e.hasBytes).toBe(true)
  })

  it('reports usage', async () => {
    await addToVault(fakeFile('a.pdf', 1, 2048), { text: 'a' })
    const usage = await vaultUsage()
    expect(usage.count).toBe(1)
    expect(usage.bytes).toBe(2048)
  })
})

describe('extractText', () => {
  it('returns an empty string for data that is not a PDF rather than throwing', async () => {
    const junk = new TextEncoder().encode('not a pdf at all')
    expect(await extractText(junk)).toBe('')
  }, 20000)
})
