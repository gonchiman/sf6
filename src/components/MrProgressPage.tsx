import { useCallback, useMemo, useState } from 'react'
import { HOME, MR_PROGRESS } from '../lib/navigation'
import { mrCharacters, mrFilename } from '../lib/mrHistoryFile'
import {
  editMatchRange, matchNumber, mrMatchPage, recentMatchCounts, resolveMatchRange, sampleMrHistory, selectMrSeries,
  type MatchRange, type MrHistory,
} from '../lib/mrProgress'
import { ContentTabs } from './ContentTabs'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import { matchRangeLabel, MrProgressChart } from './MrProgressChart'
import { MrProgressExport } from './MrProgressExport'
import { MrProgressTable } from './MrProgressTable'
import { MrRatingInput } from './MrRatingInput'
import { MrTargetPicker, useMrTarget } from './MrTargetPicker'
import { useMrRecording } from './useMrRecording'
import { useChartWidth } from './SteamPlayerCountCharts'
import './MrProgressPage.css'

const settings = '設定'
const output = '出力'
const location = [HOME.label, MR_PROGRESS.label]
const views = [['chart', 'グラフ'], ['table', '表']] as const
type View = typeof views[number][0]

function MatchBoundary({ label, value, total, onCommit }: {
  label: string; value: number; total: number; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return <label>
    <input aria-label={label} type="number" inputMode="numeric" min={1} max={total} step={1}
      value={draft ?? value}
      onChange={event => setDraft(event.currentTarget.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
      onBlur={event => {
        if (draft !== null) onCommit(event.currentTarget.valueAsNumber)
        setDraft(null)
      }} />
    戦目
  </label>
}

function MatchRangePicker({ range, total, onChange }: {
  range: MatchRange; total: number; onChange: (range: MatchRange) => void
}) {
  function choose(preset: string) {
    if (preset === 'custom') onChange(resolveMatchRange(range, total))
    else onChange(recentMatchCounts.find(n => String(n) === preset) ?? 'all')
  }
  return <div className="mr-range">
    <label><span>表示範囲</span>
      <select value={typeof range === 'object' ? 'custom' : range} onChange={event => choose(event.target.value)}>
        {recentMatchCounts.map(count => <option key={count} value={count} disabled={count > total}>直近{count}戦</option>)}
        <option value="all">全{matchNumber(total)}戦</option>
        <option value="custom">範囲指定</option>
      </select>
    </label>
    {typeof range === 'object' && <div className="mr-range-bounds">
      <MatchBoundary label="開始試合" value={range.first} total={total}
        onCommit={first => onChange(editMatchRange(range, 'first', first, total))} />
      <span aria-hidden="true">〜</span>
      <MatchBoundary label="終了試合" value={range.last} total={total}
        onCommit={last => onChange(editMatchRange(range, 'last', last, total))} />
    </div>}
  </div>
}

export function MrProgressPage() {
  const target = useMrTarget()
  // Switching files also discards the previous range, edit state and write revision.
  return <MrRecord key={mrFilename(target.player)} {...target} />
}

function MrRecord({ player, select }: ReturnType<typeof useMrTarget>) {
  const [history, setHistory] = useState(sampleMrHistory)
  const [editing, setEditing] = useState(false)
  const [range, setRange] = useState<MatchRange>('all')
  const [view, setView] = useState<View>('chart')
  const [page, setPage] = useState<number>()
  const show = useCallback((next: MrHistory) => {
    setHistory(next)
    setRange('all')
    setPage(undefined)
  }, [])
  const recording = useMrRecording(show, player)
  const characterName = mrCharacters[player?.character ?? 'ken']
  const available = !player || !history.isSample
  const source = history.isSample ? '架空データ' : recording.saved === history ? '保存済み' : '入力データ'
  const total = history.values.length - 1
  const series = useMemo(() => ({ ...selectMrSeries(history, range), characterName }), [history, range, characterName])
  const { ref, width } = useChartWidth(available && view === 'chart')
  const { values } = series
  const table = mrMatchPage(series, page)
  const viewLabel = views.find(([id]) => id === view)![1]
  const summary = <div className="mr-foot" aria-live="polite">
    <span>{view === 'table' && series.battles?.length ? characterName + '　' : ''}ランクマッチ｜{series.hasGaps && '記録上の'}{matchRangeLabel(series)}</span>
    <span>1試合ごと　{matchNumber(values.length - 1)}戦</span>
  </div>

  function changeRange(next: MatchRange) {
    setRange(next)
    setPage(undefined)
  }

  return <div className="mr-progress">
    <section aria-labelledby="mr-settings">
      <div className="directory-heading">
        <h2 id="mr-settings">{settings}</h2>
        <ElementLocationCopyButton segments={[...location, settings]} />
      </div>
      <div className="mr-fields">
        <MrTargetPicker player={player} select={select} disabled={recording.busy} />
        {available && <MatchRangePicker range={range} total={total} onChange={changeRange} />}
        <div className="mr-source">
          <span aria-live="polite">{available ? `${source}（${matchNumber(total)}戦${history.gaps?.length ? '・欠測' + matchNumber(history.gaps.length) + 'か所' : ''}）`
            : recording.busy ? '読み込み中…' : recording.error ? '読み込み失敗' : '記録なし'}</span>
          {recording.folders && <button type="button" onClick={recording.choose} disabled={recording.busy}>
            {recording.store ? '保存先を変更' : '保存先を選択'}
          </button>}
          {(recording.store || recording.error) && <button type="button" onClick={recording.refresh} disabled={recording.busy}>
            {recording.folders && recording.error?.code === 'permission' ? '再許可' : '再読み込み'}
          </button>}
          <button type="button" disabled={recording.busy} aria-haspopup="dialog" onClick={() => setEditing(true)}>MR入力</button>
        </div>
      </div>
      {recording.error && !editing && <p role="alert">{recording.error.message}</p>}
    </section>
    {available && <section aria-labelledby="mr-output">
      <div className="directory-heading mr-output-heading">
        <h2 id="mr-output">{output}</h2>
        <ContentTabs id="mr-view" className="mr-view-tabs" label="MR推移の表示形式"
          value={view} options={views} onChange={setView} />
        <span className="mr-score" aria-live="polite">{matchNumber(values[0])} → {matchNumber(values.at(-1)!)} MR</span>
        <div className="mr-actions">
          <MrProgressExport series={series} rows={view === 'table' ? table.rows : undefined} />
          <ElementLocationCopyButton segments={[...location, output, viewLabel]} />
        </div>
      </div>
      <div role="tabpanel" id="mr-view-panel-chart" aria-labelledby="mr-view-tab-chart" hidden={view !== 'chart'}>
        {view === 'chart' && <>
          <div ref={ref} className="mr-plot"><MrProgressChart series={series} width={width} /></div>
          {summary}
        </>}
      </div>
      <div role="tabpanel" id="mr-view-panel-table" aria-labelledby="mr-view-tab-table" hidden={view !== 'table'}>
        {view === 'table' && <>
          {summary}
          {history.battleError && <p role="status" className="mr-battle-error">{history.battleError}</p>}
          <MrProgressTable {...table} characterName={characterName} onPage={setPage} />
        </>}
      </div>
    </section>}
    {editing && <MrRatingInput history={history} recording={recording} onClose={() => setEditing(false)} onShow={next => {
      show(next)
      setEditing(false)
    }} />}
  </div>
}
