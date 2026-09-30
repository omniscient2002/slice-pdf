import { useCallback, useRef, useState } from 'react'
import { toast, type ExternalToast } from 'sonner'

/** Whatever sonner accepts as a toast argument, minus the message-only form. */
type ToastOptions = Exclude<Parameters<typeof toast.error>[1], undefined> | ExternalToast
import { usePdfStore } from '../store'
import type { PdfFile, ProcessedOutput } from '../types'

/**
 * Running an operation over every file in the workspace.
 *
 * Seven of the tool views had this loop written out separately, and they drifted:
 * some checked for an abort before each file and some did not, some reported
 * progress and some did not, and the failure paths disagreed about whether a
 * file that failed was left marked "error" while the others carried on. The shape
 * is not complicated, which is exactly why it kept being copied.
 *
 * Behaviour that is deliberately uniform, because it should never have varied:
 *
 *   - One file failing marks that file and carries on with the rest. Stopping
 *     the whole batch because one PDF is malformed is the wrong default when
 *     someone is clearing twenty files and one of them is damaged.
 *   - Progress is 0-1 across the whole batch, not per file, so the bar means the
 *     same thing in every tool.
 *   - Cancelling is not an error: it reports nothing and leaves no file in a
 *     failed state.
 */

export interface BatchRunContext {
  file: PdfFile
  /** 0-1 progress within this one file. */
  onProgress: (fraction: number) => void
  signal: AbortSignal
  index: number
  total: number
}

export interface BatchOptions {
  /** Runs one file. Return the outputs it produced. */
  run: (ctx: BatchRunContext) => Promise<ProcessedOutput[]>
  /**
   * Shown when a file fails.
   *
   * Return a plain message, or a full toast options object when the tool wants to
   * offer something back — Split offers "Try Again", and flattening that to a
   * string would quietly remove a retry the user could see.
   */
  onFileFailed?: (file: PdfFile, error: unknown) => string | ToastOptions | void
  /** Shown when the user cancels. */
  onCancelled?: () => string | void
  /** Overridable so a test can drive it without a running app. */
  deps?: { toastError: typeof toast.error; toastMessage: typeof toast.message }
}

export interface BatchProcess {
  working: boolean
  /** 0-1 across the whole batch, or undefined when not running. */
  progress: number | undefined
  processAll: () => Promise<void>
  cancel: () => void
}

const ABORTED = 'Aborted'

export function useBatchProcess(options: BatchOptions): BatchProcess {
  const files = usePdfStore((s) => s.files)
  const setStatus = usePdfStore((s) => s.setStatus)
  const setResults = usePdfStore((s) => s.setResults)

  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState<number | undefined>(undefined)
  const abortRef = useRef<AbortController | null>(null)

  // Kept in a ref so `processAll` does not need the caller's callbacks in its
  // dependency list, which is what made each hand-written copy subtly different.
  const latest = useRef(options)
  latest.current = options

  const cancel = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const processAll = useCallback(async () => {
    const { run, onFileFailed, onCancelled, deps } = latest.current
    const toastError = deps?.toastError ?? toast.error
    const toastMessage = deps?.toastMessage ?? toast.message

    if (files.length === 0) {
      toastError('Add at least one PDF first.')
      return
    }

    setWorking(true)
    setProgress(0)

    const outputs: ProcessedOutput[] = []
    let failed: PdfFile | null = null

    const controller = new AbortController()
    abortRef.current = controller

    try {
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) throw new Error(ABORTED)

        failed = null
        setStatus(file.id, 'processing')

        try {
          const produced = await run({
            file,
            index,
            total: files.length,
            signal: controller.signal,
            onProgress: (fraction) => setProgress((index + fraction) / files.length),
          })
          outputs.push(...produced)
          setStatus(file.id, 'done')
        } catch (error) {
          if (controller.signal.aborted) throw new Error(ABORTED)
          // Isolate the failure: mark this file and keep going.
          setStatus(file.id, 'error')
          const custom = onFileFailed?.(file, error)
          if (custom === undefined) toastError('One of the PDFs could not be processed.')
          else toastError(typeof custom === 'string' ? custom : custom as never)
          failed = file
        }
      }
      void failed
      setResults(outputs)
    } catch (error) {
      if ((error as Error)?.message !== ABORTED) {
        toastError('Something went wrong and the run was stopped.')
      } else {
        const message = onCancelled?.()
        if (typeof message === 'string') toastMessage(message)
      }
    } finally {
      setWorking(false)
      setProgress(undefined)
      abortRef.current = null
    }
  }, [files, setStatus, setResults])

  return { working, progress, processAll, cancel }
}
