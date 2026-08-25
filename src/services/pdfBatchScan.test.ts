import { describe, it, expect } from 'vitest'
import { packagePdfsToZip } from './pdfBatchScan'
import JSZip from 'jszip'

describe('pdfBatchScan', () => {
  it('deduplicates duplicate filenames in the ZIP', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const zipBytes = await packagePdfsToZip([
      { name: 'scan.pdf', bytes },
      { name: 'scan.pdf', bytes },
      { name: 'scan.pdf', bytes }
    ])

    const zip = await JSZip.loadAsync(zipBytes)
    const names = Object.keys(zip.files).filter(n => !zip.files[n].dir)
    expect(names.length).toBe(3)
    expect(names).toContain('scan.pdf')
    expect(names).toContain('scan_1.pdf')
    expect(names).toContain('scan_2.pdf')
  })

  it('appends .pdf when missing', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const zipBytes = await packagePdfsToZip([{ name: 'doc', bytes }])
    const zip = await JSZip.loadAsync(zipBytes)
    expect(Object.keys(zip.files).some(n => n === 'doc.pdf')).toBe(true)
  })
})
