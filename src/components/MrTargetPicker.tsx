import { useState } from 'react'
import { isMrTarget, mrCharacters, type MrTarget } from '../lib/mrHistoryFile'
import { CollectionHistoryDialog } from './CollectionHistoryDialog'

const selectionKey = 'od-lab:mr-target:v1'

export function useMrTarget() {
  const [player, setPlayer] = useState<MrTarget | undefined>(() => {
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(selectionKey) ?? 'null')
      if (isMrTarget(stored)) return stored
    } catch { /* Storage is optional. */ }
  })

  function select(next?: MrTarget) {
    if (next?.character === player?.character && next?.playerId === player?.playerId) return
    try {
      if (next) window.localStorage.setItem(selectionKey, JSON.stringify(next))
      else window.localStorage.removeItem(selectionKey)
    } catch { /* Keep the choice for this view even if storage is disabled. */ }
    setPlayer(next)
  }
  return { player, select }
}

export function MrTargetPicker({ player, select, disabled }: ReturnType<typeof useMrTarget> & { disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  function choose(next?: MrTarget) {
    select(next)
    setOpen(false)
  }
  return <div className="mr-character">
    <span>記録対象</span>
    <button type="button" aria-haspopup="dialog" disabled={disabled}
      onClick={() => { setError(false); setOpen(true) }}>
      {player ? `${mrCharacters[player.character]}　${player.playerId}` : 'ケン（ID未指定）'}
    </button>
    {open && <CollectionHistoryDialog title="記録対象" className="mr-dialog mr-target" onClose={() => setOpen(false)}>
      <form onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const next = { playerId: String(form.get('playerId')).normalize('NFKC').trim(), character: form.get('character') }
        if (isMrTarget(next)) choose(next)
        else setError(true)
      }}>
        <label>ユーザーコード
          <input name="playerId" inputMode="numeric" autoComplete="off" defaultValue={player?.playerId}
            required aria-invalid={error} onChange={() => setError(false)} />
        </label>
        <label>キャラ
          <select name="character" defaultValue={player?.character ?? 'ryu'}>
            {Object.entries(mrCharacters).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {error && <p role="alert">ユーザーコードを10桁の数字で入力してください。</p>}
        <div className="mr-dialog-actions">
          {player && <button type="button" onClick={() => choose()}>ケン（ID未指定）に戻す</button>}
          <button type="submit" className="mr-save">記録を開く</button>
        </div>
      </form>
    </CollectionHistoryDialog>}
  </div>
}
