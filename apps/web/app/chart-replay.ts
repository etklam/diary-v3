export const MIN_REPLAY_BARS = 2

export type ReplaySpeedMs = 1000 | 500 | 250

export const REPLAY_SPEEDS: readonly { speedMs: ReplaySpeedMs; label: string }[] = [
  { speedMs: 1000, label: '1x' },
  { speedMs: 500, label: '2x' },
  { speedMs: 250, label: '4x' },
]

export type BarReplayState = {
  active: boolean
  cursor: number
  playing: boolean
  speedMs: ReplaySpeedMs
}

export function createInitialReplayState(): BarReplayState {
  return { active: false, cursor: 0, playing: false, speedMs: 1000 }
}

/** Starts bar replay at ~60% of available bars (always masking at least the latest bar). */
export function startBarReplay(totalBars: number, startCursor?: number): BarReplayState {
  const count = Number.isFinite(totalBars) ? Math.max(0, Math.trunc(totalBars)) : 0
  if (count < MIN_REPLAY_BARS) return createInitialReplayState()
  const maxStart = count - 2
  const defaultCursor = Math.max(0, Math.min(maxStart, Math.floor(count * 0.6)))
  const cursor =
    startCursor !== undefined && Number.isInteger(startCursor) && startCursor >= 0 && startCursor <= maxStart
      ? startCursor
      : defaultCursor
  return { active: true, cursor, playing: false, speedMs: 1000 }
}

export function stepReplayForward(state: BarReplayState, totalBars: number): BarReplayState {
  const count = Number.isFinite(totalBars) ? Math.max(0, Math.trunc(totalBars)) : 0
  if (!state.active || count <= 0) return state
  const maxCursor = count - 1
  const nextCursor = Math.min(maxCursor, state.cursor + 1)
  return {
    ...state,
    cursor: nextCursor,
    playing: nextCursor >= maxCursor ? false : state.playing,
  }
}

export function stepReplayBackward(state: BarReplayState): BarReplayState {
  if (!state.active) return state
  return {
    ...state,
    cursor: Math.max(0, state.cursor - 1),
    playing: false,
  }
}

export function seekReplay(state: BarReplayState, targetIndex: number, totalBars: number): BarReplayState {
  const count = Number.isFinite(totalBars) ? Math.max(0, Math.trunc(totalBars)) : 0
  if (!state.active || count <= 0) return state
  const maxCursor = count - 1
  const raw = Number.isFinite(targetIndex) ? Math.trunc(targetIndex) : 0
  const cursor = Math.max(0, Math.min(maxCursor, raw))
  return {
    ...state,
    cursor,
    playing: cursor >= maxCursor ? false : state.playing,
  }
}

export function toggleReplayPlaying(state: BarReplayState, totalBars: number): BarReplayState {
  const count = Number.isFinite(totalBars) ? Math.max(0, Math.trunc(totalBars)) : 0
  if (!state.active || count < MIN_REPLAY_BARS) return state
  if (!state.playing && state.cursor >= count - 1) {
    return { ...state, cursor: 0, playing: true }
  }
  return { ...state, playing: !state.playing }
}

export function setReplaySpeed(state: BarReplayState, speedMs: ReplaySpeedMs): BarReplayState {
  return state.speedMs === speedMs ? state : { ...state, speedMs }
}

export function exitBarReplay(): BarReplayState {
  return createInitialReplayState()
}

export function sliceReplayBars<T>(bars: readonly T[], state: BarReplayState): readonly T[] {
  if (!state.active) return bars
  if (bars.length === 0) return []
  return bars.slice(0, Math.min(bars.length, Math.max(0, state.cursor) + 1))
}
