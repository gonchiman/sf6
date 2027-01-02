import { useMemo, useState } from 'react'
import { HOME, MR_PROGRESS } from '../lib/navigation'
import {
  editMatchRange, matchNumber, mrMatchPage, parseMrHistory, recentMatchCounts, resolveMatchRange, sampleMrHistory, selectMrSeries,
  type MatchRange, type MrHistory,
} from '../lib/mrProgress'
import { CollectionHistoryDialog } from './CollectionHistoryDialog'
import { ContentTabs } from './ContentTabs'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import { matchRangeLabel, MrProgressChart } from './MrProgressChart'
import { MrProgressExport } from './MrProgressExport'
import { MrProgressTable } from './MrProgressTable'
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

function RatingInput({ history, onShow, onClose }: {
  history: MrHistory; onShow: (history: MrHistory) => void; onClose: () => void
}) {
  const [error, setError] = useState('')
  return <CollectionHistoryDialog title="ケンのMRを入力" className="mr-dialog mr-input" onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault()
      const input = new FormData(event.currentTarget).get('ratings')
      try {
        onShow({ values: parseMrHistory(String(input)), isSample: false })
      } catch (err) {
        setError(err instanceof Error ? err.message : '入力値を確認してください。')
      }
    }}>
      <label>開始時のMR、各試合後のMR（古い順・空白または改行区切り）
        <textarea name="ratings" autoComplete="off" spellCheck={false} rows={6} required
          placeholder="1500 1508 1501 1510" defaultValue={history.isSample ? '' : history.values.join(' ')}
          onChange={() => setError('')} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="mr-dialog-actions">
        <span>この画面でのみ使用・保存なし</span>
        {!history.isSample && <button type="button" onClick={() => onShow(sampleMrHistory)}>架空データに戻す</button>}
        <button type="submit">表示する</button>
      </div>
    </form>
  </CollectionHistoryDialog>
}

export function MrProgressPage() {
  const [history, setHistory] = useState(sampleMrHistory)
  const [editing, setEditing] = useState(false)
  const [range, setRange] = useState<MatchRange>('all')
  const [view, setView] = useState<View>('chart')
  const [page, setPage] = useState<number>()
  const total = history.values.length - 1
  const series = useMemo(() => selectMrSeries(history, range), [history, range])
  const { ref, width } = useChartWidth(view === 'chart')
  const { values } = series
  const table = mrMatchPage(series, page)
  const viewLabel = views.find(([id]) => id === view)![1]
  const summary = <div className="mr-foot" aria-live="polite">
    <span>ランクマッチ｜{matchRangeLabel(series)}</span>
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
        <div className="mr-character"><span>キャラ</span><strong>ケン</strong></div>
        <MatchRangePicker range={range} total={total} onChange={changeRange} />
        <div className="mr-source">
          <span>{history.isSample ? '架空データ' : '入力データ'}（{matchNumber(total)}戦）</span>
          <button type="button" aria-haspopup="dialog" onClick={() => setEditing(true)}>MR入力</button>
        </div>
      </div>
    </section>
    <section aria-labelledby="mr-output">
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
          <MrProgressTable {...table} onPage={setPage} />
        </>}
      </div>
    </section>
    {editing && <RatingInput history={history} onClose={() => setEditing(false)} onShow={next => {
      setHistory(next)
      changeRange('all')
      setEditing(false)
    }} />}
  </div>
}
