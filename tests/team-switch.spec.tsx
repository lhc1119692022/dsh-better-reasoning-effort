// @vitest-environment jsdom
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots/src/client/index.ts'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerTeamSwitch, TeamSwitch } from '../src/client/injection/team-switch.js'
import { syncSliderEnabled } from '../src/client/slider-pref.js'
import type { ClientContext } from '../src/client/types.js'

const options = 'conversation.input.model.options'
const pane = 'conversation.input.model.pane'

it('shadows only the live Team summary and restores it on preference changes, pane unload and disposal', async () => {
  // Use the actual 0.3 ledger for priority, per-cell winners and notifications.
  const slots = Object.assign(new SlotCore(), { inject: (_key: string, install: () => unknown) => install() })
  const register = slots.register.bind(slots) as (opt: object, component: unknown) => () => void
  const native = () => null
  register({ name: 'root', children: {
    [options]: { kind: 'list', scope: 'session' }, [pane]: { kind: 'keyed', scope: 'session' },
  } }, native)
  register({ name: options, id: 'agent-team', locale: 'agent-team' }, native)
  register({ name: options, id: 'other' }, native)
  const winner = () => slots.entriesOfSlot(options).find(row => row.options.id === 'agent-team')!
  const dispose = registerTeamSwitch({ slots } as unknown as ClientContext)
  const actions = { selectTeamMode: vi.fn(), requestDisableConfirmation: vi.fn() }
  const inject = vi.fn((_id: string) => actions)
  const addPane = () => register({ name: pane, key: 'agent-team', locale: 'agent-team', inject }, native)
  try {
    expect(winner().component).toBe(native)
    const removePane = addPane()
    await Promise.resolve()
    expect(winner().component).toBe(TeamSwitch)
    expect(slots.entriesOfSlot(options)).toHaveLength(2)
    expect(winner().inject?.('s1' as never)).toEqual({ teamActions: actions })
    expect(inject).toHaveBeenCalledWith('s1')
    const current = winner()
    register({ name: pane, key: 'other' }, native)
    await Promise.resolve()
    expect(winner()).toBe(current)
    syncSliderEnabled(false)
    expect(winner().component).toBe(native)
    syncSliderEnabled(true)
    expect(winner().component).toBe(TeamSwitch)
    removePane()
    await Promise.resolve()
    expect(winner().component).toBe(native)
    addPane()
    await Promise.resolve()
    expect(winner().component).toBe(TeamSwitch)
  } finally {
    dispose()
    syncSliderEnabled(true)
  }
  expect(winner().component).toBe(native)
})

type Props = Parameters<typeof TeamSwitch>[0]
const roots: ReturnType<typeof createRoot>[] = []
afterEach(() => { for (const root of roots.splice(0)) root.unmount() })

function setup() {
  const node = document.createElement('div')
  const root = createRoot(node)
  roots.push(root)
  const selectTeamMode = vi.fn(async (_enabled: boolean): Promise<string | null> => null)
  const requestDisableConfirmation = vi.fn()
  const openPane = vi.fn(), dismiss = vi.fn(), reportFailure = vi.fn()
  const state = {
    agentTeam: { enabled: false } as { enabled: boolean } | undefined,
    modelSelection: { lastUsed: null } as { lastUsed: unknown } | undefined,
  }
  const render = (overrides?: Partial<Props>) => flushSync(() => root.render(
    <TeamSwitch sessionId="s1" locked={false} openPane={openPane} dismiss={dismiss} reportFailure={reportFailure}
      useSession={select => select({ subagent: null })} useSessions={select => select({ byId: {} })}
      useProjection={((key: keyof typeof state) => state[key]) as Props['useProjection']}
      t={(key, params) => `${key}${params?.message ?? ''}`}
      teamActions={{ selectTeamMode, requestDisableConfirmation }} {...overrides} />,
  ))
  render()
  return { node, state, render, selectTeamMode, requestDisableConfirmation, openPane, dismiss, reportFailure }
}

describe('Team switch in the root menu', () => {
  it('toggles in one click, ignores repeat clicks while saving and follows the saved state', async () => {
    const { node, state, render, openPane, selectTeamMode } = setup()
    const button = node.querySelector<HTMLButtonElement>('button[role="switch"]')!
    const pill = button.querySelector<HTMLElement>('.bre-slider-setting-switch')!
    expect(button.getAttribute('aria-checked')).toBe('false')
    let finish!: () => void
    selectTeamMode.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(null) }))
    flushSync(() => { pill.click(); button.click() })
    expect(selectTeamMode).toHaveBeenCalledTimes(1)
    expect(selectTeamMode).toHaveBeenCalledWith(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.getAttribute('aria-checked')).toBe('false')
    finish()
    await vi.waitFor(() => expect(button.getAttribute('aria-busy')).toBe('false'))
    state.agentTeam = { enabled: true }
    render()
    expect(button.getAttribute('aria-checked')).toBe('true')
    expect(pill.classList.contains('is-on')).toBe(true)
    button.click()
    expect(selectTeamMode).toHaveBeenLastCalledWith(false)
    expect(openPane).not.toHaveBeenCalled()
  })

  it('uses the original confirmation rather than saving directly after a model request', () => {
    const { node, state, render, selectTeamMode, dismiss, requestDisableConfirmation, openPane } = setup()
    state.agentTeam = { enabled: true }
    state.modelSelection = { lastUsed: {} }
    render()
    node.querySelector('button')!.click()
    expect(dismiss).toHaveBeenCalledBefore(requestDisableConfirmation)
    expect(requestDisableConfirmation).toHaveBeenCalledOnce()
    expect(selectTeamMode).not.toHaveBeenCalled()
    expect(openPane).not.toHaveBeenCalled()
  })

  it('keeps the control unavailable for child sessions, missing projections and locks', () => {
    const { node, state, render, selectTeamMode } = setup()
    render({ useSessions: select => select({ byId: { s1: { origin: 'subagent' } } }) })
    expect(node.querySelector('button')).toBeNull()
    render({ useSession: select => select({ subagent: {} }) })
    expect(node.querySelector('button')).toBeNull()
    render({ locked: true })
    node.querySelector('button')!.click()
    state.modelSelection = undefined
    render()
    node.querySelector('button')!.click()
    expect(selectTeamMode).not.toHaveBeenCalled()
    state.agentTeam = undefined
    render()
    expect(node.querySelector('button')).toBeNull()
  })

  it('reports refusals without flipping the thumb and retains navigation for incompatible panes', async () => {
    const { node, render, selectTeamMode, reportFailure, openPane } = setup()
    selectTeamMode.mockResolvedValueOnce('not saved')
    node.querySelector('button')!.click()
    await vi.waitFor(() => expect(reportFailure).toHaveBeenCalledWith('mode.failednot saved'))
    expect(node.querySelector('button')!.getAttribute('aria-checked')).toBe('false')
    render({ teamActions: {} })
    node.querySelector<HTMLButtonElement>('[data-model-menu-pane="agent-team"]')!.click()
    expect(openPane).toHaveBeenCalledWith({ key: 'agent-team', title: 'command.title' })
  })
})
