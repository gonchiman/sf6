import { useRef, useState } from 'react'
import type { MrProgressSeries } from '../lib/mrProgress'
import { chartPngFilename, saveChartPng } from '../lib/saveChartPng'
import { ChartSaveButton } from './ChartSaveButton'
import { CollectionHistoryDialog } from './CollectionHistoryDialog'
import { matchRangeLabel, MrProgressChart } from './MrProgressChart'

export function MrProgressExport({ series }: { series: MrProgressSeries }) {
  const image = useRef<SVGSVGElement>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [customName, setCustomName] = useState<string | null>(null)
  const source = series.isSample ? '_架空データ' : ''
  const autoName = `ケン_${series.unit}推移${source}_${matchRangeLabel(series)}_幅1920px_比率16x9.png`
  const filename = customName?.trim() || autoName
  const preview = <MrProgressChart series={series} width={960} imageRef={image} />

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
    <button type="button" className="output-icon-button" aria-label="グラフ出力へ"
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span className="output-icon-face" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12h16m-6-6 6 6-6 6" />
        </svg>
      </span>
    </button>
    {open ? <CollectionHistoryDialog title="グラフ出力" className="mr-dialog" onClose={() => setOpen(false)}>
      <div className="mr-export">
        {preview}
        <label>ファイル名
          <input value={customName ?? autoName} onChange={event => setCustomName(event.target.value)} />
        </label>
        {filename !== chartPngFilename(filename) && <span>保存名　{chartPngFilename(filename)}</span>}
        <div className="mr-dialog-actions">
          <span>PNG　1,920 × 1,080 px</span>
          <button type="button" disabled={customName === null} onClick={() => setCustomName(null)}>自動名に戻す</button>
          <button type="button" onClick={save} disabled={saving} aria-busy={saving}>{saving ? '保存中…' : '画像を保存'}</button>
        </div>
        {error}
      </div>
    </CollectionHistoryDialog> : <><div hidden>{preview}</div>{error}</>}
  </>
}
