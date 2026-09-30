import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePdfStore } from './store'
import { bindNavigate, navigateToTool } from './router'
import type { CropOptions, PdfFile } from './types'

/**
 * The shared workspace store.
 *
 * Two things earn tests here specifically. First, the store is the one piece of
 * state every tool reads and writes, and it has none: a bug in here does not
 * show up as one broken tool, it shows up as every tool being subtly wrong.
 *
 * Second, `setTool` and `navigateTool` no longer touch the address bar
 * themselves — they hand off to the router through a bridge, because the store
 * cannot call hooks. That handoff is the kind of seam that fails silently: the
 * workspace resets correctly and the URL does not change, or the URL changes and
 * the files stay. Both look like a routing problem from the outside.
 */

function file(id: string, name = `${id}.pdf`): PdfFile {
  return {
    id,
    file: new File([new Uint8Array([1, 2, 3])], name, { type: 'application/pdf' }),
    name,
    pages: 1,
    size: 3,
    status: 'ready',
    bytes: new ArrayBuffer(3),
  }
}

describe('the workspace store', () => {
  beforeEach(() => {
    // Capture navigations instead of performing them.
    bindNavigate(() => {})
    usePdfStore.getState().reset()
  })

  it('starts empty', () => {
    const s = usePdfStore.getState()
    expect(s.files).toEqual([])
    expect(s.activeId).toBeNull()
    expect(s.points).toEqual({})
    expect(s.results).toEqual([])
    expect(s.cropOptions).toEqual({})
  })

  describe('files', () => {
    it('adds files and makes the first one active', () => {
      usePdfStore.getState().add([file('a'), file('b')])
      const s = usePdfStore.getState()
      expect(s.files).toHaveLength(2)
      expect(s.activeId).toBe('a')
    })

    it('removes a file and drops the state keyed by it', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b')])
      store.togglePoint('a', 1)

      store.remove('a')

      const s = usePdfStore.getState()
      expect(s.files.map((f) => f.id)).toEqual(['b'])
      expect(s.points.a).toBeUndefined()
      // The active file was removed, so something has to be active instead.
      expect(s.activeId).toBe('b')
    })

    it('keeps the active file when a different one is removed', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b')])
      store.active('b')
      store.remove('a')
      expect(usePdfStore.getState().activeId).toBe('b')
    })

    it('leaves nothing active when the last file goes', () => {
      const store = usePdfStore.getState()
      store.add([file('a')])
      store.remove('a')
      expect(usePdfStore.getState().activeId).toBeNull()
    })
  })

  describe('split points', () => {
    it('toggles a page on and off, kept in order', () => {
      const store = usePdfStore.getState()
      store.add([file('a')])

      store.togglePoint('a', 3)
      store.togglePoint('a', 1)
      store.togglePoint('a', 2)
      expect(usePdfStore.getState().points.a).toEqual([1, 2, 3])

      store.togglePoint('a', 2)
      expect(usePdfStore.getState().points.a).toEqual([1, 3])
    })

    it('toggles rather than accumulating duplicates', () => {
      const store = usePdfStore.getState()
      store.add([file('a')])

      store.togglePoint('a', 1)
      expect(usePdfStore.getState().points.a).toEqual([1])

      store.togglePoint('a', 1)
      expect(usePdfStore.getState().points.a).toEqual([])

      store.togglePoint('a', 1)
      expect(usePdfStore.getState().points.a).toEqual([1])
    })

    it('clears one file without touching another', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b')])
      store.togglePoint('a', 1)
      store.togglePoint('b', 2)

      store.clearPoints('a')

      expect(usePdfStore.getState().points.a).toEqual([])
      expect(usePdfStore.getState().points.b).toEqual([2])
    })
  })

  describe('crop options', () => {
    it('stores per file and per page without clobbering its neighbours', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b')])

      const crop = (n: number): CropOptions => ({
        topPercent: 0,
        bottomPercent: n / 100,
        leftPercent: 0,
        rightPercent: 0,
      })

      store.setCropOptions('a', 1, crop(10))
      store.setCropOptions('a', 2, crop(20))
      store.setCropOptions('b', 1, crop(30))

      const { cropOptions } = usePdfStore.getState()
      expect(cropOptions.a[1].bottomPercent).toBe(0.1)
      expect(cropOptions.a[2].bottomPercent).toBe(0.2)
      expect(cropOptions.b[1].bottomPercent).toBe(0.3)
    })
  })

  describe('reordering', () => {
    it('moves a file down past the one below it', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b'), file('c')])

      store.reorderFiles(0, 2)

      expect(usePdfStore.getState().files.map((f) => f.id)).toEqual(['b', 'a', 'c'])
    })

    it('moves a file up without consuming the slot it left', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b'), file('c')])

      store.reorderFiles(2, 0)

      expect(usePdfStore.getState().files.map((f) => f.id)).toEqual(['c', 'a', 'b'])
    })

    it('is a no-op when the indices are out of range or unchanged', () => {
      const store = usePdfStore.getState()
      store.add([file('a'), file('b')])

      store.reorderFiles(0, 0)
      expect(usePdfStore.getState().files.map((f) => f.id)).toEqual(['a', 'b'])

      // Past the end of the list. splice used to clamp and silently move the
      // file to the bottom, which reordered the queue on a drag that had
      // already lost its target.
      store.reorderFiles(0, 9)
      expect(usePdfStore.getState().files.map((f) => f.id)).toEqual(['a', 'b'])
    })
  })

  describe('switching tool', () => {
    it('setTool clears the workspace and navigates', () => {
      const nav = vi.fn()
      bindNavigate(nav)
      const store = usePdfStore.getState()
      store.add([file('a')])
      store.togglePoint('a', 1)

      store.setTool('dashboard')

      const s = usePdfStore.getState()
      expect(s.files).toEqual([])
      expect(s.points).toEqual({})
      expect(s.results).toEqual([])
      expect(nav).toHaveBeenCalledWith('/', undefined)
    })

    it('navigateTool keeps the workspace', () => {
      const nav = vi.fn()
      bindNavigate(nav)
      const store = usePdfStore.getState()
      store.add([file('a')])

      store.navigateTool('compress')

      expect(usePdfStore.getState().files).toHaveLength(1)
      expect(nav).toHaveBeenCalledWith('/compress-pdf', undefined)
    })

    it('navigates to a real path for every tool that has one', () => {
      // A tool with no path in routes.json would navigate to '/', which lands the
      // user on the dashboard while the store believes they moved.
      const nav = vi.fn()
      bindNavigate(nav)

      for (const tool of ['merge', 'split', 'compress', 'flows', 'vault', 'safety'] as const) {
        nav.mockClear()
        navigateToTool(tool)
        expect(nav).toHaveBeenCalledTimes(1)
        const [path] = nav.mock.calls[0]
        expect(path, `${tool} navigated to ${path}`).not.toBe('/')
      }
    })
  })

  describe('modals', () => {
    it('opens and closes the help modal', () => {
      const store = usePdfStore.getState()
      store.openHelp('merge')
      expect(usePdfStore.getState().helpTool).toBe('merge')
      store.closeHelp()
      expect(usePdfStore.getState().helpTool).toBeNull()
    })

    it('keeps only one confirm dialog at a time', () => {
      const store = usePdfStore.getState()
      store.requestConfirm({ title: 'First', message: '', onConfirm: () => {} })
      store.requestConfirm({ title: 'Second', message: '', onConfirm: () => {} })
      expect(usePdfStore.getState().confirm?.title).toBe('Second')
      store.closeConfirm()
      expect(usePdfStore.getState().confirm).toBeNull()
    })
  })
})
