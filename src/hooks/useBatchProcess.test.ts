// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBatchProcess } from './useBatchProcess'
import { usePdfStore } from '../store'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * The batch runner shared by every tool.
 *
 * This logic was hand-written into seven tool views and drifted: some loops
 * checked for cancellation between files and some did not, and the failure paths
 * disagreed about whether one bad PDF should abandon the rest. Consolidating it
 * is only worth anything if the consolidated behaviour is pinned down, because
 * "one file fails, the others still finish" is a promise the UI makes on all
 * seven screens at once.
 */

function file(id: string): PdfFile {
  return {
    id,
    file: new File([new Uint8Array([1, 2, 3])], `${id}.pdf`, { type: 'application/pdf' }),
    name: `${id}.pdf`,
    pages: 1,
    size: 3,
    status: 'ready',
    bytes: new ArrayBuffer(3),
  }
}

function output(file: PdfFile): ProcessedOutput {
  return { id: `${file.id}-out`, name: `${file.id}-out.pdf`, bytes: new Uint8Array([1]) }
}

/** A hook wired to the real store, with toasts captured instead of shown. */
function setup(options: Parameters<typeof useBatchProcess>[0]) {
  const toastError = vi.fn()
  const toastMessage = vi.fn()
  const view = renderHook(() =>
    useBatchProcess({ ...options, deps: { toastError: toastError as never, toastMessage: toastMessage as never } })
  )
  return { ...view, toastError, toastMessage }
}

describe('useBatchProcess', () => {
  beforeEach(() => {
    usePdfStore.getState().reset()
  })

  it('runs every file and collects the output', async () => {
    usePdfStore.getState().add([file('a'), file('b'), file('c')])
    const run = vi.fn(async ({ file: f }: { file: PdfFile }) => [output(f)])

    const { result } = setup({ run })

    await act(async () => { await result.current.processAll() })

    expect(run).toHaveBeenCalledTimes(3)
    expect(usePdfStore.getState().results).toHaveLength(3)
    expect(usePdfStore.getState().files.every((f) => f.status === 'done')).toBe(true)
    expect(result.current.working).toBe(false)
    expect(result.current.progress).toBeUndefined()
  })

  it('refuses to run on an empty workspace', async () => {
    const run = vi.fn()
    const { result, toastError } = setup({ run: run as never })

    await act(async () => { await result.current.processAll() })

    expect(run).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith('Add at least one PDF first.')
  })

  it('carries on past a file that fails, and says which', async () => {
    usePdfStore.getState().add([file('a'), file('bad'), file('c')])
    const run = vi.fn(async ({ file: f }: { file: PdfFile }) => {
      if (f.id === 'bad') throw new Error('malformed')
      return [output(f)]
    })

    const { result, toastError } = setup({ run, onFileFailed: () => 'That file was damaged.' })

    await act(async () => { await result.current.processAll() })

    // The batch finished: the good files either side of the bad one still ran.
    expect(run).toHaveBeenCalledTimes(3)
    expect(usePdfStore.getState().results).toHaveLength(2)

    const statuses = Object.fromEntries(usePdfStore.getState().files.map((f) => [f.id, f.status]))
    expect(statuses).toEqual({ a: 'done', bad: 'error', c: 'done' })
    expect(toastError).toHaveBeenCalledWith('That file was damaged.')
  })

  it('uses a generic message when the view does not know the cause', async () => {
    usePdfStore.getState().add([file('a')])
    const run = vi.fn(async () => { throw new Error('boom') })

    const { result, toastError } = setup({ run })

    await act(async () => { await result.current.processAll() })

    expect(toastError).toHaveBeenCalledWith('One of the PDFs could not be processed.')
  })

  it('reports progress across the whole batch, not per file', async () => {
    usePdfStore.getState().add([file('a'), file('b'), file('c'), file('d')])

    const { result } = setup({
      run: async ({ onProgress }) => {
        onProgress(0)
        onProgress(0.5)
        onProgress(1)
        return []
      },
    })

    await act(async () => { await result.current.processAll() })

    expect(result.current.progress).toBeUndefined()
  })

  it('stops between files when cancelled, without reporting a failure', async () => {
    usePdfStore.getState().add([file('a'), file('b'), file('c')])

    let seen = 0
    const { result, toastError, toastMessage } = setup({
      run: async ({ file: f, signal }) => {
        seen++
        if (seen === 2) result.current.cancel()
        // Aborting mid-file must surface as an abort, not as a failed file.
        await Promise.resolve()
        if (signal.aborted) throw new Error('Aborted')
        return [output(f)]
      },
      onCancelled: () => 'Cancelled.',
    })

    await act(async () => { await result.current.processAll() })

    // Cancelling mid-file stops the run between files: the first finished, the
    // one it was cancelled during unwound, and the third never started.
    expect(seen).toBe(2)
    expect(toastError).not.toHaveBeenCalled()
    expect(toastMessage).toHaveBeenCalledWith('Cancelled.')

    const statuses = Object.fromEntries(usePdfStore.getState().files.map((f) => [f.id, f.status]))
    expect(statuses.a).toBe('done')
    // The file being cancelled when the user stopped is not a failed file.
    expect(statuses.b).not.toBe('error')
    // And nothing was written to it as though it had succeeded either.
    expect(statuses.c).not.toBe('done')
  })

  it('does not report anything when cancelled silently', async () => {
    usePdfStore.getState().add([file('a')])
    const { result, toastMessage } = setup({
      run: async ({ file: f }) => {
        result.current.cancel()
        return [output(f)]
      },
    })

    await act(async () => { await result.current.processAll() })

    expect(toastMessage).not.toHaveBeenCalled()
  })

  it('clears its state even when the run throws something unexpected', async () => {
    usePdfStore.getState().add([file('a')])
    const { result, toastError } = setup({
      run: async () => { throw new Error('a real failure') },
    })

    await act(async () => { await result.current.processAll() })

    await waitFor(() => expect(result.current.working).toBe(false))
    expect(result.current.progress).toBeUndefined()
    expect(toastError).toHaveBeenCalled()
  })
})
