import { describe, expect, it } from 'vitest'
import {
  MIN_REPLAY_BARS,
  createInitialReplayState,
  exitBarReplay,
  seekReplay,
  setReplaySpeed,
  sliceReplayBars,
  startBarReplay,
  stepReplayBackward,
  stepReplayForward,
  toggleReplayPlaying,
} from '../../apps/web/app/chart-replay'

describe('chart-replay state machine', () => {
  it('requires at least MIN_REPLAY_BARS bars and always hides at least the last bar on start', () => {
    expect(startBarReplay(0)).toEqual(createInitialReplayState())
    expect(startBarReplay(1)).toEqual(createInitialReplayState())

    const minStart = startBarReplay(MIN_REPLAY_BARS)
    expect(minStart).toEqual({ active: true, cursor: 0, playing: false, speedMs: 1000 })

    const defaultStart = startBarReplay(10)
    expect(defaultStart.active).toBe(true)
    expect(defaultStart.cursor).toBe(6)
    expect(defaultStart.playing).toBe(false)

    expect(startBarReplay(10, 9).cursor).toBe(6)
    expect(startBarReplay(10, 2).cursor).toBe(2)
  })

  it('steps forward/backward, clamps seek bounds, and stops playing at the end', () => {
    const started = startBarReplay(5, 2)
    expect(sliceReplayBars([10, 20, 30, 40, 50], started)).toEqual([10, 20, 30])

    let state = toggleReplayPlaying(started, 5)
    expect(state.playing).toBe(true)

    state = stepReplayForward(state, 5)
    expect(state.cursor).toBe(3)
    expect(state.playing).toBe(true)

    state = stepReplayForward(state, 5)
    expect(state.cursor).toBe(4)
    expect(state.playing).toBe(false)

    // Restarting play from the last bar rewinds cleanly to bar 0.
    state = toggleReplayPlaying(state, 5)
    expect(state.cursor).toBe(0)
    expect(state.playing).toBe(true)

    state = stepReplayBackward(state)
    expect(state.cursor).toBe(0)
    expect(state.playing).toBe(false)

    state = setReplaySpeed(seekReplay(state, 99, 5), 250)
    expect(state.cursor).toBe(4)
    expect(state.speedMs).toBe(250)
    expect(state.playing).toBe(false)

    expect(exitBarReplay()).toEqual(createInitialReplayState())
    expect(sliceReplayBars([10, 20, 30, 40, 50], exitBarReplay())).toEqual([10, 20, 30, 40, 50])
  })
})
