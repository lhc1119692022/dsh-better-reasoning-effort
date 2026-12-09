import { describe, expect, it, vi } from 'vitest'
import {
  attachGoogleThinkingBridges,
  augmentGoogleModelDescriptor,
  installGoogleThinkingBridge,
  resolveExtendedGoogleWireLevel,
  usesGoogleThinkingLevelId,
} from '../src/google-thinking-bridge.js'

type StreamOptions = Record<string, unknown>
type FakeModel = {
  id: string
  api: string
  provider: string
  reasoning: boolean
  thinkingLevelMap?: Record<string, string | null>
}
type TestSnapshot = {
  models: {
    streamSimple: (model: FakeModel, context: unknown, options?: StreamOptions) => Promise<unknown>
  }
}

function makeGoogleAdapterClass(model: FakeModel) {
  const snapshot: TestSnapshot = {
    models: {
      streamSimple: vi.fn(async (callModel: FakeModel, _context: unknown, options?: StreamOptions) => {
        const reasoning = options?.['reasoning'] as string | undefined
        const mapped = reasoning ? callModel.thinkingLevelMap?.[reasoning] : undefined
        const resolved = typeof mapped === 'string' ? mapped.toLowerCase() : reasoning
        // Simulate pi-ai 1.3.0 / 1.5.2 resolveGoogleThinkingLevel rejecting anything beyond high.
        if (reasoning && !['minimal', 'low', 'medium', 'high'].includes(resolved ?? '')) {
          throw new Error(`Unsupported Google thinking level mapping for ${callModel.provider}/${callModel.id}: ${reasoning} -> ${String(mapped)}`)
        }
        const initialPayload = {
          model: callModel.id,
          contents: [],
          config: {
            thinkingConfig: {
              includeThoughts: true,
              thinkingLevel: resolved?.toUpperCase(),
            },
          },
        }
        const onPayload = options?.['onPayload'] as ((payload: unknown, m: unknown) => Promise<unknown>) | undefined
        return onPayload ? await onPayload(initialPayload, callModel) : initialPayload
      }),
    },
  }

  class Adapter {
    current(): TestSnapshot { return snapshot }
    modelOf(_snapshot?: TestSnapshot, _provider?: string, _modelId?: string): FakeModel { return model }
    streamWithSnapshot(request: Record<string, unknown>, callSnapshot: TestSnapshot): AsyncIterable<unknown> {
      const reasoning = request['reasoningEffort'] as string | undefined
      const resolvedModel = this.modelOf(callSnapshot, String(request['provider'] ?? ''), String(request['model'] ?? ''))
      return (async function* () {
        yield await callSnapshot.models.streamSimple(resolvedModel, {}, {
          ...(reasoning === undefined ? {} : { reasoning }),
          onPayload: (payload: Record<string, unknown>) => ({ ...payload, preserved: true }),
        })
      })()
    }
  }
  return { Adapter, snapshot }
}

async function collect(stream: AsyncIterable<unknown>): Promise<unknown[]> {
  const out: unknown[] = []
  for await (const item of stream) out.push(item)
  return out
}

describe('Google extended thinkingLevel helpers', () => {
  it('detects Google thinkingLevel-capable model ids', () => {
    expect(usesGoogleThinkingLevelId('z1-gemini/gemini-4-neon')).toBe(true)
    expect(usesGoogleThinkingLevelId('xg-gemini/gemini-4-hydrogen')).toBe(true)
    expect(usesGoogleThinkingLevelId('gemini-3.8-flash')).toBe(true)
    expect(usesGoogleThinkingLevelId('gemma-4-31b-it')).toBe(true)
    expect(usesGoogleThinkingLevelId('gemini-2.5-pro')).toBe(false)
    expect(usesGoogleThinkingLevelId('gpt-6-astra')).toBe(false)
  })

  it('resolves extended wire levels and ignores standard native levels', () => {
    const model: FakeModel = {
      id: 'z1-gemini/gemini-4-neon',
      api: 'google-generative-ai',
      provider: 'magpie-gemini',
      reasoning: true,
      thinkingLevelMap: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
    }
    expect(resolveExtendedGoogleWireLevel(model, 'xhigh')).toBe('XHIGH')
    expect(resolveExtendedGoogleWireLevel(model, 'max')).toBe('MAX')
    expect(resolveExtendedGoogleWireLevel(model, 'high')).toBeUndefined()
    expect(resolveExtendedGoogleWireLevel(model, 'low')).toBeUndefined()
    expect(resolveExtendedGoogleWireLevel(model, 'off')).toBeUndefined()
    expect(resolveExtendedGoogleWireLevel({ ...model, api: 'openai-responses' }, 'xhigh')).toBeUndefined()
    expect(resolveExtendedGoogleWireLevel({ ...model, id: 'gemini-2.5-pro' }, 'xhigh')).toBeUndefined()
  })

  it('respects custom wire spellings declared in thinkingLevelMap', () => {
    const model: FakeModel = {
      id: 'gemini-4-neon',
      api: 'google-vertex',
      provider: 'vertex',
      reasoning: true,
      thinkingLevelMap: { xhigh: 'extra_high' },
    }
    expect(resolveExtendedGoogleWireLevel(model, 'xhigh')).toBe('EXTRA_HIGH')
  })

  it('augments capped Google Gemini 4 descriptors with curated xhigh without touching narrow or non-Google models', () => {
    const cappedNeon: FakeModel = {
      id: 'z1-gemini/gemini-4-neon',
      api: 'google-generative-ai',
      provider: 'magpie-gemini',
      reasoning: true,
      thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: null, max: null },
    }
    const augmented = augmentGoogleModelDescriptor(cappedNeon)
    expect(augmented.thinkingLevelMap?.['xhigh']).toBe('xhigh')
    expect(augmented.thinkingLevelMap?.['max']).toBeNull()
    expect(cappedNeon.thinkingLevelMap?.['xhigh']).toBeNull()

    // Non-xhigh Gemini models (e.g. Gemini 4 Argon / Gemini 3.1 Pro) remain unchanged.
    const argon: FakeModel = {
      id: 'z1-gemini/gemini-4-argon',
      api: 'google-generative-ai',
      provider: 'magpie-gemini',
      reasoning: true,
      thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: null, max: null },
    }
    expect(augmentGoogleModelDescriptor(argon)).toBe(argon)

    // Intentionally narrow ladder (high disabled) is left untouched.
    const narrow: FakeModel = {
      ...cappedNeon,
      thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: null, xhigh: null, max: null },
    }
    expect(augmentGoogleModelDescriptor(narrow)).toBe(narrow)

    // Non-Google routes are never touched.
    const anthropicRoute: FakeModel = { ...cappedNeon, api: 'anthropic-messages' }
    expect(augmentGoogleModelDescriptor(anthropicRoute)).toBe(anthropicRoute)
  })
})

describe('Google thinkingLevel adapter bridge', () => {
  const neon: FakeModel = {
    id: 'z1-gemini/gemini-4-neon',
    api: 'google-generative-ai',
    provider: 'magpie-gemini',
    reasoning: true,
    thinkingLevelMap: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh' },
  }

  it('rewrites thinkingConfig.thinkingLevel to XHIGH instead of throwing in pi-ai', async () => {
    const { Adapter, snapshot } = makeGoogleAdapterClass(neon)
    const original = Adapter.prototype.streamWithSnapshot
    const adapter = new Adapter()

    // Without the bridge, pi-ai's resolveGoogleThinkingLevel rejects xhigh.
    await expect(
      collect(adapter.streamWithSnapshot({ provider: 'magpie-gemini', model: neon.id, reasoningEffort: 'xhigh' }, snapshot)),
    ).rejects.toThrow('Unsupported Google thinking level mapping')

    const bridge = installGoogleThinkingBridge(Adapter.prototype)
    try {
      const result = await collect(
        adapter.streamWithSnapshot({ provider: 'magpie-gemini', model: neon.id, reasoningEffort: 'xhigh' }, snapshot),
      )
      expect(result).toEqual([
        {
          model: neon.id,
          contents: [],
          preserved: true,
          config: {
            thinkingConfig: {
              includeThoughts: true,
              thinkingLevel: 'XHIGH',
            },
          },
        },
      ])

      // Standard levels remain native and untouched.
      const highResult = await collect(
        adapter.streamWithSnapshot({ provider: 'magpie-gemini', model: neon.id, reasoningEffort: 'high' }, snapshot),
      )
      expect(highResult).toEqual([
        {
          model: neon.id,
          contents: [],
          preserved: true,
          config: {
            thinkingConfig: {
              includeThoughts: true,
              thinkingLevel: 'HIGH',
            },
          },
        },
      ])
    } finally {
      bridge.dispose()
    }
    expect(Adapter.prototype.streamWithSnapshot).toBe(original)
  })

  it('exposes xhigh through modelOf() for capped Gemini 4 configs and sends XHIGH end-to-end', async () => {
    const cappedNeon: FakeModel = {
      id: 'z1-gemini/gemini-4-neon',
      api: 'google-generative-ai',
      provider: 'magpie-gemini',
      reasoning: true,
      thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: null, max: null },
    }
    const { Adapter, snapshot } = makeGoogleAdapterClass(cappedNeon)
    const originalModelOf = Adapter.prototype.modelOf
    const adapter = new Adapter()
    const bridge = installGoogleThinkingBridge(Adapter.prototype)
    try {
      const resolved = adapter.modelOf(snapshot, 'magpie-gemini', cappedNeon.id)
      expect(resolved.thinkingLevelMap?.['xhigh']).toBe('xhigh')

      const result = await collect(
        adapter.streamWithSnapshot({ provider: 'magpie-gemini', model: cappedNeon.id, reasoningEffort: 'xhigh' }, snapshot),
      )
      expect(result).toEqual([
        {
          model: cappedNeon.id,
          contents: [],
          preserved: true,
          config: {
            thinkingConfig: {
              includeThoughts: true,
              thinkingLevel: 'XHIGH',
            },
          },
        },
      ])
    } finally {
      bridge.dispose()
    }
    expect(Adapter.prototype.modelOf).toBe(originalModelOf)
  })

  it('attaches once per live adapter prototype from llm registry and cleans up on dispose', () => {
    const { Adapter } = makeGoogleAdapterClass(neon)
    const original = Adapter.prototype.streamWithSnapshot
    const llm = {
      adapters: new Map([
        ['magpie-gemini', { adapter: new Adapter() }],
        ['magpie-gemini-2', { adapter: new Adapter() }],
      ]),
    }
    const installed = new Map()
    attachGoogleThinkingBridges(llm, installed)
    expect(installed.size).toBe(1)
    expect(Adapter.prototype.streamWithSnapshot).not.toBe(original)
    for (const bridge of installed.values()) bridge.dispose()
    expect(Adapter.prototype.streamWithSnapshot).toBe(original)
  })
})
