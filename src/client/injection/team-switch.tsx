/** Inline the Team setting in the slider menu without taking over its save or confirmation flow. */
import { useRef, useState, type ReactNode } from 'react'
import type { OwnerOf, Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { sliderEnabled, subscribeSliderEnabled } from '../slider-pref.js'
import type { ClientContext, SlotRegistrarFace } from '../types.js'

const OPTIONS = 'conversation.input.model.options'
const PANE = 'conversation.input.model.pane'
const TEAM = 'agent-team'

/** Session-bound actions supplied by DSH 0.3's agent-team pane. */
interface TeamActions {
  selectTeamMode: (enabled: boolean) => Promise<string | null>
  requestDisableConfirmation: () => void
}

type TeamSwitchProps = OwnerOf<typeof OPTIONS> & {
  sessionId: string
  useSession: (select: (snapshot: { subagent: unknown }) => boolean) => boolean
  useSessions: (select: (state: { byId: Record<string, { origin?: string }> }) => boolean) => boolean
  useProjection(key: 'agentTeam'): { enabled: boolean } | undefined
  useProjection(key: 'modelSelection'): { lastUsed: unknown } | undefined
  teamActions?: Partial<TeamActions>
  t: Translate
}

export function TeamSwitch(props: TeamSwitchProps): ReactNode {
  const { sessionId, useSession, useSessions, useProjection, locked, teamActions, t } = props
  const addressedChild = useSession(session => session.subagent !== null)
  const listedChild = useSessions(state => state.byId[sessionId]?.origin === 'subagent')
  const mode = useProjection('agentTeam')
  const history = useProjection('modelSelection')
  const [pending, setPending] = useState(false)
  const saving = useRef(false)
  if (addressedChild || listedChild || mode === undefined) return null

  const title = t('command.title')
  const { selectTeamMode, requestDisableConfirmation } = teamActions ?? {}
  // If the pane's injected contract changes, keep its own UI reachable.
  if (typeof selectTeamMode !== 'function' || typeof requestDisableConfirmation !== 'function') {
    return <button type="button" role="menuitem" className="bre-team-row" disabled={locked}
      data-model-menu-pane={TEAM} onClick={() => props.openPane({ key: TEAM, title })}>
      <span>{title}</span><span>{t(mode.enabled ? 'mode.on' : 'mode.off')} ›</span>
    </button>
  }

  const toggle = async (): Promise<void> => {
    if (locked || saving.current || history === undefined) return
    if (mode.enabled && history.lastUsed !== null) {
      props.dismiss()
      requestDisableConfirmation()
      return
    }
    saving.current = true
    setPending(true)
    try {
      const failure = await selectTeamMode(!mode.enabled)
      if (failure !== null) props.reportFailure(t('mode.failed', { message: failure }))
    } catch (error) {
      props.reportFailure(t('mode.failed', { message: error instanceof Error ? error.message : String(error) }))
    } finally {
      saving.current = false
      setPending(false)
    }
  }

  // A native disabled button loses focus and the menu closes on blur. Keep
  // focus during a save and let only the saved projection move the thumb.
  return <button type="button" role="switch" className="bre-team-row" title={t('mode.description')}
    disabled={locked || history === undefined} aria-disabled={locked || history === undefined || pending}
    aria-checked={mode.enabled} aria-busy={pending} onClick={toggle}>
    <span>{title}</span>
    <span className={'bre-slider-setting-switch' + (mode.enabled ? ' is-on' : '')} aria-hidden="true">
      <span className="bre-slider-setting-switch-knob" />
    </span>
  </button>
}

type PaneInjector = (sessionId: string) => unknown

interface MenuSlots extends SlotRegistrarFace {
  entriesOfSlot(name: string): readonly {
    options: { key?: string; id?: string; priority?: number }
    locale?: string
    inject?: PaneInjector
  }[]
  subscribe(name: string, listener: () => void): () => void
}

/** Shadow only the stock Team summary, never its pane, overlay, or other menu extensions. */
export function registerTeamSwitch(ctx: ClientContext): () => void {
  const slots = (ctx as ClientContext & { slots?: MenuSlots }).slots
  if (!slots?.entriesOfSlot || !slots.subscribe) return () => {}
  const dispose = slots.inject(OPTIONS, () => {
    let active: { inject: PaneInjector; remove: () => void } | undefined
    const sync = (): void => {
      const inject = sliderEnabled()
        ? slots.entriesOfSlot(PANE).find(entry => entry.options.key === TEAM && entry.locale === TEAM)?.inject
        : undefined
      // Other extensions can add panes without disturbing a focused switch.
      if (active?.inject === inject) return
      active?.remove()
      active = undefined
      if (!inject) return
      const summary = slots.entriesOfSlot(OPTIONS).find(entry => entry.options.id === TEAM)
      if (summary?.locale !== TEAM || (summary.options.priority ?? 0) !== 0) return
      const remove = slots.register({
        name: OPTIONS, id: TEAM, priority: -1, locale: TEAM,
        inject: sessionId => ({ teamActions: sessionId ? inject(sessionId) : undefined }),
      }, TeamSwitch)
      active = { inject, remove }
    }
    sync()
    const offPane = slots.subscribe(PANE, sync)
    const offSlider = subscribeSliderEnabled(sync)
    return () => { offPane(); offSlider(); active?.remove() }
  })
  return typeof dispose === 'function' ? dispose as () => void : () => {}
}
