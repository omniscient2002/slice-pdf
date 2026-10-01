import { describe, it, expect } from 'vitest'
import { FLOW_PRESETS, instantiatePreset } from './flowPresets'
import { missingParams, startArtifactFor, validateFlow } from './flowGraph'

describe('the ready-made flow catalog', () => {
  it('has unique ids, names and non-empty chains', () => {
    expect(FLOW_PRESETS.length).toBeGreaterThan(0)
    expect(new Set(FLOW_PRESETS.map((p) => p.id)).size).toBe(FLOW_PRESETS.length)
    for (const preset of FLOW_PRESETS) {
      expect(preset.name.trim()).not.toBe('')
      expect(preset.description.trim()).not.toBe('')
      expect(preset.stages.length).toBeGreaterThan(0)
    }
  })

  it('is a legal chain under its own start kind', () => {
    for (const preset of FLOW_PRESETS) {
      const start = startArtifactFor(preset.stages, [])
      expect(validateFlow(preset.stages, start)).toEqual([])
    }
  })

  it('carries no per-file answers — those belong to the next run, not the catalog', () => {
    for (const preset of FLOW_PRESETS) {
      for (const stage of preset.stages) {
        expect(stage.overrides).toEqual({})
      }
    }
  })

  it('runs out of the box, except the one that needs a password', () => {
    for (const preset of FLOW_PRESETS) {
      const missing = preset.stages.flatMap((s) => missingParams(s))
      if (preset.id === 'stamp-and-lock') {
        expect(missing.map((m) => m.key)).toContain('password')
        expect(preset.fillIn).toMatch(/password/i)
      } else {
        expect(missing).toEqual([])
      }
    }
  })

  it('pins the chains people actually repeat', () => {
    const chains = Object.fromEntries(
      FLOW_PRESETS.map((p) => [p.id, p.stages.map((s) => s.op)])
    )
    expect(chains['shrink-for-sharing']).toEqual(['compress', 'rename'])
    expect(chains['split-and-shrink']).toEqual(['split', 'compress', 'rename'])
    expect(chains['merge-into-one']).toEqual(['sort', 'merge', 'compress', 'rename'])
    expect(chains['scan-paperwork']).toEqual(['scan', 'compress', 'rename'])
    expect(chains['stamp-and-lock']).toEqual(['stamps', 'protect'])
    expect(chains['fix-shrink-name']).toEqual(['repair', 'compress', 'rename'])
    expect(chains['pdf-to-word']).toEqual(['compress', 'convert'])
  })
})

describe('instantiatePreset', () => {
  it('mints a fresh flow id every time', () => {
    const preset = FLOW_PRESETS[0]
    const a = instantiatePreset(preset)
    const b = instantiatePreset(preset)
    expect(a.id).not.toBe(b.id)
    expect(a.id).not.toBe(preset.id)
    expect(a.name).toBe(preset.name)
  })

  it('deep-copies the rules, so editing the flow never touches the catalog', () => {
    const preset = FLOW_PRESETS[0]
    const before = JSON.stringify(preset.stages)
    const copy = instantiatePreset(preset)
    copy.stages[0].defaults.level = 'mutated'
    copy.stages[0].overrides['x'] = { level: 'extreme' }
    expect(JSON.stringify(preset.stages)).toBe(before)
    copy.stages.forEach((s, i) => {
      expect(s).not.toBe(preset.stages[i])
      expect(s.defaults).not.toBe(preset.stages[i].defaults)
    })
  })
})
