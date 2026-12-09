/**
 * Google extended thinkingLevel bridge: lets `google-generative-ai` and
 * `google-vertex` routes send `xhigh` / `max` (and custom wire spellings beyond
 * pi-ai's hardcoded `MINIMAL`/`LOW`/`MEDIUM`/`HIGH` ceiling) on live adapters
 * running older `@earendil-works/pi-ai` builds.
 *
 * Why this exists:
 * `pi-ai`'s `resolveGoogleThinkingLevel()` only accepts `minimal | low | medium | high`
 * and throws `Unsupported Google thinking level mapping` for `xhigh` / `max`
 * even when the model's `thinkingLevelMap` explicitly declares them and the
 * upstream endpoint (e.g. Gemini 4 Neon / Hydrogen, or a Gemini gateway) accepts
 * `thinkingConfig.thinkingLevel: "XHIGH"`. Meanwhile `@google/genai` passes
 * `config.thinkingConfig` through verbatim to the wire JSON.
 *
 * How it works:
 * When a `google-generative-ai` / `google-vertex` request asks for a level
 * whose mapped wire value is outside `{minimal, low, medium, high}`:
 *   1. Clone the model descriptor for that call with that level's entry
 *      temporarily pointed at `'high'` so pi-ai's validation and
 *      `usesGoogleThinkingLevel` branch succeed cleanly without throwing.
 *   2. Chain `options.onPayload` to rewrite `params.config.thinkingConfig.thinkingLevel`
 *      to the real wire spelling (uppercased, e.g. `'xhigh'` -> `'XHIGH'`, or
 *      whatever explicit spelling the model's `thinkingLevelMap` declares)
 *      right before `@google/genai` sends the request.
 *
 * If a future `pi-ai` release natively supports `xhigh` / `max` on Google
 * protocols, the wire payload still receives the exact same intended spelling.
 * Standard levels (`minimal`, `low`, `medium`, `high`, `off`, or unset) pass
 * through untouched with zero overhead.
 *
 * @module dsh-better-reasoning-effort/google-thinking-bridge
 */

import { adapterPrototypeOf } from './fast-mode/bridge.js'
import { suggestEfforts } from './knowledge.js'

const OWNER = Symbol.for('dsh-better-reasoning-effort.google-thinking-bridge')

const GOOGLE_APIS = new Set(['google-generative-ai', 'google-vertex'])
const NATIVE_GOOGLE_LEVELS = new Set(['minimal', 'low', 'medium', 'high'])
const EXTENDED_LEVEL_KEYS = ['xhigh', 'max'] as const

interface ModelDescriptor {
  api?: unknown
  id?: unknown
  reasoning?: unknown
  thinkingLevelMap?: Record<string, string | null | undefined>
}

interface PiModels {
  streamSimple: (model: unknown, context: unknown, options?: Record<string, unknown>) => unknown
}

interface PiSnapshot {
  models: PiModels
  [key: string]: unknown
}

interface AdapterSurface {
  current(): PiSnapshot
  modelOf(snapshot: PiSnapshot, provider: string, model: string): ModelDescriptor
  streamWithSnapshot(options: Record<string, unknown>, snapshot: PiSnapshot): AsyncIterable<unknown>
}

/** Bridge handle. */
export interface GoogleThinkingBridge {
  /** The prototype carrying the wrap. */
  readonly target: object
  /** Restore the original method. */
  dispose(): void
}

/**
 * Mirror of pi-ai's `usesGoogleThinkingLevel(model)`: only discrete
 * `thinkingLevel` models (Gemini 3 Pro/Flash, Gemini 4+, Gemma 4, latest
 * aliases) send `thinkingConfig.thinkingLevel`; older 2.5 models use token
 * budgets instead.
 */
export function usesGoogleThinkingLevelId(modelId: unknown): boolean {
  if (typeof modelId !== 'string' || modelId.length === 0) return false
  const id = modelId.toLowerCase()
  return (
    /gemini-3(?:\.\d+)?-(?:pro|flash)/.test(id)
    || /gemini-(?:[4-9]|[1-9]\d)/.test(id)
    || id === 'gemini-flash-latest'
    || id === 'gemini-flash-lite-latest'
    || /gemma-?4/.test(id)
  )
}

/**
 * Resolve whether one Google `streamSimple` call needs an extended
 * `thinkingLevel` rewrite, and if so return the exact wire string to put into
 * `config.thinkingConfig.thinkingLevel` (uppercased to match Google's enum
 * convention, e.g. `"XHIGH"`).
 *
 * Returns `undefined` when the call is not a Google thinkingLevel model, has no
 * reasoning level, or resolves to a standard level (`minimal`/`low`/`medium`/`high`)
 * that pi-ai already handles natively.
 */
export function resolveExtendedGoogleWireLevel(
  model: ModelDescriptor | undefined,
  reasoning: unknown,
): string | undefined {
  if (model === undefined || model.reasoning !== true) return undefined
  if (typeof model.api !== 'string' || !GOOGLE_APIS.has(model.api)) return undefined
  if (!usesGoogleThinkingLevelId(model.id)) return undefined
  if (typeof reasoning !== 'string' || reasoning.length === 0 || reasoning === 'off') return undefined

  const map = model.thinkingLevelMap
  const mapped = map !== undefined && typeof map === 'object' ? map[reasoning] : undefined
  if (mapped === null) return undefined
  const raw = typeof mapped === 'string' && mapped.trim().length > 0 ? mapped.trim() : reasoning
  const lower = raw.toLowerCase()
  if (NATIVE_GOOGLE_LEVELS.has(lower)) return undefined
  return raw.toUpperCase()
}

function rewriteGooglePayload(payload: unknown, wireLevel: string): unknown {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return payload
  const record = payload as Record<string, unknown>
  const config = record['config']
  if (typeof config !== 'object' || config === null || Array.isArray(config)) return payload
  const configRecord = config as Record<string, unknown>
  const thinkingConfig = configRecord['thinkingConfig']
  if (typeof thinkingConfig !== 'object' || thinkingConfig === null || Array.isArray(thinkingConfig)) return payload
  const thinkingRecord = thinkingConfig as Record<string, unknown>
  if (thinkingRecord['thinkingLevel'] === undefined) return payload
  return {
    ...record,
    config: {
      ...configRecord,
      thinkingConfig: {
        ...thinkingRecord,
        thinkingLevel: wireLevel,
      },
    },
  }
}

function wrapGoogleCall(
  model: ModelDescriptor,
  options: Record<string, unknown> | undefined,
  reasoning: string,
  wireLevel: string,
): { model: ModelDescriptor; options: Record<string, unknown> } {
  const safeModel: ModelDescriptor = {
    ...model,
    thinkingLevelMap: {
      ...(model.thinkingLevelMap ?? {}),
      [reasoning]: 'high',
    },
  }
  const previous = options?.['onPayload']
  const nextOptions: Record<string, unknown> = {
    ...(options ?? {}),
    async onPayload(payload: unknown, callModel: unknown): Promise<unknown> {
      const transformed = typeof previous === 'function'
        ? await (previous as (payload: unknown, model: unknown) => unknown)(payload, callModel)
        : undefined
      return rewriteGooglePayload(transformed ?? payload, wireLevel)
    },
  }
  return { model: safeModel, options: nextOptions }
}

/**
 * Enhance one Google `thinkingLevel` model descriptor with extended levels
 * (`xhigh` / `max`) declared by the curated knowledge base when the model
 * already enables reasoning and reaches `high` (e.g. a gateway or agent sync
 * such as Magpie truncated `google-generative-ai` models at `high` to stay
 * within pi-ai's native ceiling).
 *
 * Returns the original descriptor untouched when:
 *   - it is not a `google-generative-ai` / `google-vertex` thinkingLevel model,
 *   - reasoning is disabled (`reasoning !== true`),
 *   - `high` is not offered (respects intentionally narrow ladders like `low`-only),
 *   - the curated knowledge base has no matched entry with `xhigh` / `max`, or
 *   - the descriptor already carries those extended levels.
 */
export function augmentGoogleModelDescriptor<T extends ModelDescriptor>(model: T): T {
  if (model.reasoning !== true) return model
  if (typeof model.api !== 'string' || !GOOGLE_APIS.has(model.api)) return model
  if (typeof model.id !== 'string' || !usesGoogleThinkingLevelId(model.id)) return model

  const existing = model.thinkingLevelMap
  // Only augment ladders that already reach `high`: a user or route that
  // explicitly narrowed a model below `high` (or marked `high: null`) stays untouched.
  if (existing !== undefined && existing['high'] === null) return model

  const suggestion = suggestEfforts(model.id, { api: model.api })
  if (suggestion.matched !== true || suggestion.efforts === undefined || suggestion.efforts === false) {
    return model
  }

  let nextMap: Record<string, string | null | undefined> | undefined
  for (const level of EXTENDED_LEVEL_KEYS) {
    const wire = suggestion.efforts[level]
    if (typeof wire !== 'string' || wire.length === 0) continue
    const current = existing?.[level]
    if (typeof current === 'string' && current.length > 0) continue
    nextMap ??= { ...(existing ?? {}) }
    nextMap[level] = wire
  }
  if (nextMap === undefined) return model
  return { ...model, thinkingLevelMap: nextMap }
}

/**
 * Wrap one live pi-ai adapter prototype so `google-generative-ai` /
 * `google-vertex` routes:
 *   1. expose curated extended levels (`xhigh` / `max`) through `modelOf()`
 *      even when an external config writer (such as Magpie) caps the YAML at
 *      `high` for vanilla pi-ai compatibility, and
 *   2. send the real wire `thinkingLevel` instead of failing inside pi-ai's
 *      `resolveGoogleThinkingLevel`.
 */
export function installGoogleThinkingBridge(proto: object): GoogleThinkingBridge {
  const surface = proto as Record<PropertyKey, unknown>
  const previous = surface[OWNER] as GoogleThinkingBridge | undefined
  if (previous !== undefined) previous.dispose()

  const originalStream = surface['streamWithSnapshot']
  const originalModelOf = surface['modelOf']
  if (typeof originalStream !== 'function' || typeof originalModelOf !== 'function') {
    throw new Error('incompatible pi-ai adapter: streamWithSnapshot/modelOf missing')
  }
  const original = originalStream as AdapterSurface['streamWithSnapshot']
  const origModelOf = originalModelOf as AdapterSurface['modelOf']
  let active = true

  const wrappedModelOf = function (
    this: AdapterSurface,
    snapshot: PiSnapshot,
    provider: string,
    model: string,
  ): ModelDescriptor {
    const descriptor = origModelOf.call(this, snapshot, provider, model)
    if (!active || typeof descriptor !== 'object' || descriptor === null) return descriptor
    return augmentGoogleModelDescriptor(descriptor)
  }

  const wrapped = function (
    this: AdapterSurface,
    request: Record<string, unknown>,
    snapshot: PiSnapshot,
  ): AsyncIterable<unknown> {
    if (!active) return original.call(this, request, snapshot)
    let isGoogle = false
    try {
      const provider = typeof request['provider'] === 'string' ? request['provider'] : ''
      const modelId = typeof request['model'] === 'string' ? request['model'] : ''
      if (provider.length > 0 && modelId.length > 0) {
        const descriptor = this.modelOf(snapshot, provider, modelId)
        isGoogle = typeof descriptor?.api === 'string' && GOOGLE_APIS.has(descriptor.api)
      }
    } catch {
      // Unknown route/model: leave the original call untouched.
    }
    if (!isGoogle) return original.call(this, request, snapshot)

    const models = new Proxy(snapshot.models, {
      get(target, key) {
        if (key === 'streamSimple') {
          return (model: unknown, context: unknown, callOptions?: Record<string, unknown>) => {
            const descriptor = typeof model === 'object' && model !== null ? (model as ModelDescriptor) : undefined
            const reasoning = callOptions?.['reasoning']
            const wireLevel = resolveExtendedGoogleWireLevel(descriptor, reasoning)
            if (wireLevel !== undefined && descriptor !== undefined && typeof reasoning === 'string') {
              const patched = wrapGoogleCall(descriptor, callOptions, reasoning, wireLevel)
              return target.streamSimple(patched.model, context, patched.options)
            }
            return target.streamSimple(model, context, callOptions)
          }
        }
        const value = Reflect.get(target, key, target) as unknown
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value
      },
    })
    return original.call(this, request, { ...snapshot, models })
  }

  const bridge: GoogleThinkingBridge = {
    target: proto,
    dispose(): void {
      if (!active) return
      active = false
      if (surface['streamWithSnapshot'] === wrapped) surface['streamWithSnapshot'] = original
      if (surface['modelOf'] === wrappedModelOf) surface['modelOf'] = origModelOf
      if (surface[OWNER] === bridge) delete surface[OWNER]
    },
  }
  surface['modelOf'] = wrappedModelOf
  surface['streamWithSnapshot'] = wrapped
  surface[OWNER] = bridge
  return bridge
}

/**
 * Scan every adapter currently registered on the Host `llm` service and install
 * the Google thinking bridge on each pi-ai-shaped prototype found.
 */
export function attachGoogleThinkingBridges(
  llm: unknown,
  installed: Map<object, GoogleThinkingBridge>,
  warn: (message: string) => void = () => {},
): void {
  if (typeof llm !== 'object' || llm === null) return
  const registry = (llm as { adapters?: unknown }).adapters
  if (!(registry instanceof Map)) return
  for (const registration of Map.prototype.values.call(registry) as Iterable<{ adapter?: unknown } | undefined>) {
    const proto = adapterPrototypeOf(registration?.adapter)
    if (proto === undefined || installed.has(proto)) continue
    try {
      installed.set(proto, installGoogleThinkingBridge(proto))
    } catch (error) {
      warn(`Google thinking bridge unavailable: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}
