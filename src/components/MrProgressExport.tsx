import { useRef, useState } from 'react'
import { matchNumber, mrMatchRangeLabel, type MrMatchRow, type MrProgressSeries } from '../lib/mrProgress'
import { chartPngFilename, pngDimensions, saveChartPng } from '../lib/saveChartPng'
import { tableImageLayout } from '../lib/tableImageLayout'
import { ChartSaveButton } from './ChartSaveButton'
import { CollectionHistoryDialog } from './CollectionHistoryDialog'
import { matchRangeLabel, MrProgressChart } from './MrProgressChart'
import { MrProgressTableImage } from './MrProgressTableImage'

export function MrProgressExport({ series, rows }: { series: MrProgressSeries; rows?: readonly MrMatchRow[] }) {
  const image = useRef<SVGSVGElement>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [names, setNames] = useState<{ chart?: string; table?: string }>({})
  const format = rows ? 'table' : 'chart'
  const customName = names[format]
  const title = rows ? '表の画像出力' : 'グラフ出力'
  const layout = rows && tableImageLayout(rows.length, rows.some(row => row.battle))
  const size = pngDimensions(layout ?? { width: 960, height: 540 })
  const source = series.isSample ? '_架空データ' : ''
  const suffix = rows ? `表_${mrMatchRangeLabel(rows[0].match, rows.at(-1)!.match)}_幅1920px_比率自動` : '幅1920px_比率16x9'
  const autoName = `${series.characterName ?? 'ケン'}_${series.unit}推移${source}_${matchRangeLabel(series)}_${suffix}.png`
  const filename = customName?.trim() || autoName
  // An imported character label is the only variable-length text in the public columns.
  if (layout && rows?.some(({ battle }) => battle &&
    Array.from(battle.opponent.character).length * layout.fontSize > layout.columns[3].width - layout.padding * 2)) {
    return <span role="alert">キャラ名が画像の列幅を超えるため保存できません。</span>
  }
  const preview = rows
    ? <MrProgressTableImage series={series} rows={rows} imageRef={image} />
    : <MrProgressChart series={series} width={960} imageRef={image} />

  async function save() {
    if (!image.current || saving) return
    setSaving(true)
    setFailed(false)
    try {
      await saveChartPng(image.current, filename)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  const error = failed && <span role="alert">画像を保存できませんでした。</span>
  return <>
    <ChartSaveButton saving={saving} onSave={save} />
    <button type="button" className="output-icon-button" aria-label={title + 'へ'}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span className="output-icon-face" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12h16m-6-6 6 6-6 6" />
        </svg>
      </span>
    </button>
    {open ? <CollectionHistoryDialog title={title} className="mr-dialog" onClose={() => setOpen(false)}>
      <div className="mr-export">
        {preview}
        <label>ファイル名
          <input value={customName ?? autoName} onChange={event => setNames({ ...names, [format]: event.target.value })} />
        </label>
        {filename !== chartPngFilename(filename) && <span>保存名　{chartPngFilename(filename)}</span>}
        <div className="mr-dialog-actions">
          <span>PNG　{matchNumber(size.width)} × {matchNumber(size.height)} px</span>
          <button type="button" disabled={customName === undefined} onClick={() => setNames({ ...names, [format]: undefined })}>自動名に戻す</button>
          <button type="button" onClick={save} disabled={saving} aria-busy={saving}>{saving ? '保存中…' : '画像を保存'}</button>
        </div>
        {error}
      </div>
    </CollectionHistoryDialog> : <><div hidden>{preview}</div>{error}</>}
  </>
}
