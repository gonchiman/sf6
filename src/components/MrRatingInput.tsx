import { useState } from 'react'
import { formatMrFile, MR_FILE_MAX_BYTES, mrCharacters, mrFilename, MrStorageError, parseMrFile, type MrRecord, type MrTarget } from '../lib/mrHistoryFile'
import { formatMrInput, matchNumber, parseMrInput, sampleMrHistory, type MrHistory } from '../lib/mrProgress'
import { CollectionHistoryDialog } from './CollectionHistoryDialog'
import type { useMrRecording } from './useMrRecording'

type Props = {
  history: MrHistory
  recording: ReturnType<typeof useMrRecording>
  onShow: (history: MrHistory) => void
  onClose: () => void
}

function downloadHistory({ values, gaps }: MrRecord, player?: MrTarget) {
  const file = new Blob([formatMrFile(values, player, gaps)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = mrFilename(player)
  try { link.click() } finally { window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000) }
}

export function MrRatingInput({ history, recording, onShow, onClose }: Props) {
  const { player, store, saved, save, busy, error, manual } = recording
  const character = mrCharacters[player?.character ?? 'ken']
  const [mode, setMode] = useState<string>()
  const [extra, setExtra] = useState('')
  const [all, setAll] = useState(() => !history.isSample && history !== saved ? formatMrInput(history) : undefined)
  const [restartText, setRestartText] = useState('')
  const [warning, setWarning] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [importing, setImporting] = useState(false)
  const restart = !!saved && mode === 'restart'
  const adding = !!saved && (restart || mode === 'append' || (!mode && all === undefined))
  const locked = busy || importing
  const text = restart ? restartText : adding ? extra : all ?? (saved ? formatMrInput(saved) : '')

  async function openFile(file: File) {
    setImporting(true)
    try {
      if (file.size > MR_FILE_MAX_BYTES) throw new MrStorageError('invalid')
      setAll(formatMrInput(parseMrFile(await file.text(), player)))
      setWarning('')
    } catch {
      setWarning('MR記録を読み込めませんでした。対象・形式・容量を確認してください。')
    } finally { setImporting(false) }
  }

  async function submit(persist: boolean) {
    if (locked) return
    try {
      const record = parseMrInput(text, adding ? saved : undefined, restart)
      if (!persist) return onShow({ ...record, isSample: false })
      if (manual) {
        downloadHistory(record, player)
        return onShow({ ...record, isSample: false })
      }
      if (!save) return
      if (!adding && !confirm && saved && (saved.values.some((v, i) => v !== record.values[i]) ||
        (saved.gaps?.length ?? 0) !== record.gaps.length || saved.gaps?.some(({ match, before }, i) =>
          match !== record.gaps[i].match || before !== record.gaps[i].before))) {
        setConfirm(true)
        return
      }
      await save(record)
      onClose()
    } catch (err) {
      setWarning(err instanceof Error ? err.message : '入力値を確認してください。')
    }
  }

  return <CollectionHistoryDialog title={`${character}のMRを入力`} subtitle={player && `ユーザーコード　${player.playerId}`} className="mr-dialog mr-input"
    onClose={() => { if (!locked) onClose() }}>
    <form onSubmit={event => { event.preventDefault(); void submit(!!save || manual) }}>
      {store && <div className="mr-destination">保存先　{store.label}</div>}
      {!store && recording.folders && <div className="mr-destination">
        <button type="button" disabled={locked} onClick={recording.choose}>保存先を選択</button>
      </div>}
      {manual && <label>記録を開く
        <input type="file" accept=".json,application/json" disabled={locked} onChange={event => {
          const file = event.currentTarget.files?.[0]
          if (file) void openFile(file)
          event.currentTarget.value = ''
        }} />
      </label>}
      {saved && <div className="mr-edit-mode">
        <select aria-label="入力方法" disabled={locked} value={restart ? 'restart' : adding ? 'append' : 'edit'}
          onChange={event => { setMode(event.target.value); setWarning(''); setConfirm(false) }}>
          <option value="append">試合を追加</option>
          <option value="restart">欠測後の試合を追加</option>
          <option value="edit">全試合を編集</option>
        </select>
        <span>保存済み　{matchNumber(saved.values.length - 1)}戦　最終MR {matchNumber(saved.values.at(-1)!)}</span>
      </div>}
      <label>{restart ? '再開時のMR、各試合後のMR' : adding ? '追加する試合後のMR' : '開始時のMR、各試合後のMR'}（古い順・空白または改行区切り）
        <textarea name="ratings" autoComplete="off" spellCheck={false} rows={adding ? 4 : 6} required
          placeholder={adding && !restart ? '1518 1511' : '1500 1508 1501 1510'} value={text} disabled={locked}
          onChange={event => {
            if (restart) setRestartText(event.currentTarget.value)
            else if (adding) setExtra(event.currentTarget.value)
            else setAll(event.currentTarget.value)
            setWarning('')
            setConfirm(false)
          }} />
      </label>
      {warning && warning !== error?.message && <p role="alert">{warning}</p>}
      {confirm && <p role="alert">保存済みの試合が変更または削除されます。上書きしますか？</p>}
      {error && <div className="mr-retry">
        <p role="alert">{error.message}</p>
        {store && <button type="button" disabled={locked} onClick={() => {
          setConfirm(false)
          setWarning('')
          void recording.refresh()
        }}>{error.code === 'permission' && recording.folders ? '再許可' : '再読み込み'}</button>}
      </div>}
      <div className="mr-dialog-actions">
        {!player && !history.isSample && <button type="button" disabled={locked} onClick={() => onShow(sampleMrHistory)}>架空データに戻す</button>}
        {save || manual ? <>
          <button type="button" disabled={locked} onClick={() => void submit(false)}>表示のみ</button>
          <button type="submit" disabled={locked || !!error} className="mr-save">
            {manual ? 'JSONを保存して表示' : confirm ? '上書きして保存' : adding ? '追加して保存' : '保存して表示'}
          </button>
        </> : <button type="submit" disabled={locked}>表示のみ</button>}
      </div>
    </form>
  </CollectionHistoryDialog>
}
