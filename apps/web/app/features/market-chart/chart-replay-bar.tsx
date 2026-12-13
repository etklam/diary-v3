import type { MarketOhlcvBar } from '@diary/contracts/market'
import { REPLAY_SPEEDS, type BarReplayState, type ReplaySpeedMs } from '../../chart-replay'
import { formatCount, formatDay } from '../../market-display'
import type { Locale } from '../../locale-copy'
import type { ChartCopy } from './copy'

type ChartReplayBarProps = {
  copy: ChartCopy
  locale: Locale
  replay: BarReplayState
  barsLength: number
  currentBar: MarketOhlcvBar | null
  onStepBack: () => void
  onTogglePlay: () => void
  onStepForward: () => void
  onSeek: (cursor: number) => void
  onSpeedChange: (speed: ReplaySpeedMs) => void
  onExit: () => void
}

/** Transport controls shown while bar replay is active. */
export function ChartReplayBar({
  copy,
  locale,
  replay,
  barsLength,
  currentBar,
  onStepBack,
  onTogglePlay,
  onStepForward,
  onSeek,
  onSpeedChange,
  onExit,
}: ChartReplayBarProps) {
  return (
    <div
      className="market-chart-replay-bar"
      role="region"
      aria-label={copy.replayRegionLabel}
      data-testid="market-chart-replay-bar"
    >
      <div className="market-chart-group">
        <button
          type="button"
          className="secondary button-compact"
          data-testid="replay-step-back"
          disabled={replay.cursor <= 0}
          onClick={onStepBack}
        >
          {copy.replayStepBack}
        </button>
        <button
          type="button"
          className="secondary button-compact"
          data-testid="replay-play-toggle"
          onClick={onTogglePlay}
        >
          {replay.playing ? copy.replayPause : copy.replayPlay}
        </button>
        <button
          type="button"
          className="secondary button-compact"
          data-testid="replay-step-forward"
          disabled={replay.cursor >= barsLength - 1}
          onClick={onStepForward}
        >
          {copy.replayStepForward}
        </button>
      </div>
      <input
        type="range"
        className="market-chart-replay-scrubber"
        aria-label={copy.replayScrubber}
        data-testid="replay-scrubber"
        min={0}
        max={Math.max(0, barsLength - 1)}
        value={replay.cursor}
        onChange={event => onSeek(Number(event.target.value))}
      />
      <div className="market-chart-group">
        <label className="market-chart-style">
          <span>{copy.replaySpeed}</span>
          <select
            aria-label={copy.replaySpeed}
            data-testid="replay-speed"
            value={String(replay.speedMs)}
            onChange={event => onSpeedChange(Number(event.target.value) as ReplaySpeedMs)}
          >
            {REPLAY_SPEEDS.map(option => (
              <option key={option.speedMs} value={String(option.speedMs)}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <span className="market-chart-replay-status" data-testid="replay-status">
          {currentBar ? formatDay(new Date(currentBar.timestamp * 1000).toISOString()) : '—'} ·{' '}
          {formatCount(locale, replay.cursor + 1)} / {formatCount(locale, barsLength)}
        </span>
        <button type="button" className="quiet-button button-compact" data-testid="replay-exit" onClick={onExit}>
          {copy.replayExit}
        </button>
      </div>
    </div>
  )
}
