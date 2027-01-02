import { Fragment, useId, useRef, useState } from 'react'
import { timestampLabel } from '../lib/dateTime'
import type { BattleFighter, BattleMatch } from '../lib/mrBattleLog'
import { matchNumber, mrBattleCells, mrBattleHeaders, mrBattlePeriod, mrChangeColor, mrControlLabel, type MrMatchRow } from '../lib/mrProgress'
import { useChartWidth } from './SteamPlayerCountCharts'
import '../table.css'
import './MrBattleTable.css'

function fighterCells(fighter: BattleFighter, left: boolean) {
  return [left ? '左' : '右', fighter.name, fighter.character, mrControlLabel(fighter.control),
    fighter.rank, fighter.platform, matchNumber(fighter.mr)]
}

function FighterComparison({ battle, compact }: { battle: BattleMatch; compact: boolean }) {
  const labels = ['表示位置', 'プレイヤー名', 'キャラ', '操作', 'ランク', '機種表示', '試合前MR']
  const player = fighterCells(battle.player, battle.side === 'left')
  const opponent = fighterCells(battle.opponent, battle.side === 'right')
  const headers = compact ? ['項目', '記録対象', '対戦相手'] : ['区分', ...labels]
  const rows = compact ? labels.map((label, i) => [label, player[i], opponent[i]])
    : [['記録対象', ...player], ['対戦相手', ...opponent]]

  return <table className={compact ? 'data-table mr-fighters is-compact' : 'data-table mr-fighters'} aria-label="両者の情報">
    <thead><tr>{headers.map(text => <th key={text} scope="col">{text}</th>)}</tr></thead>
    <tbody>{rows.map(([label, ...cells]) => <tr key={label}>
      <th scope="row">{label}</th>
      {cells.map((text, i) => <td key={headers[i + 1]}><bdi>{text}</bdi></td>)}
    </tr>)}</tbody>
  </table>
}

export function MrBattleSource({ battles }: { battles: BattleMatch[] }) {
  const observed = battles.map(b => b.observedAt).sort()
  const first = timestampLabel(observed[0]), last = timestampLabel(observed.at(-1)!)
  return <div className="mr-battle-source">
    <span>Buckler　{mrBattlePeriod(battles)}</span>
    <span>取得　{first === last ? first : first + '〜' + last}</span>
  </div>
}

export function MrMatchGap({ columns }: { columns: number }) {
  return <tr className="mr-match-gap"><td colSpan={columns}>欠測</td></tr>
}

export function MrBattleTable({ rows, characterName }: { rows: MrMatchRow[]; characterName: string }) {
  const { ref, width } = useChartWidth(true, 960)
  const [selected, setSelected] = useState<BattleMatch>()
  const trigger = useRef<HTMLButtonElement>(null)
  const detailId = useId()
  const headers = mrBattleHeaders(characterName)
  const compact = width < 580
  const showControl = width >= 370
  const showOpponentMr = width >= 480
  const count = compact ? 5 + Number(showControl) + Number(showOpponentMr) : 9

  function close() {
    trigger.current?.focus({ preventScroll: true })
    setSelected(undefined)
  }

  return <div ref={ref} className="data-table-scroll mr-battle-scroll" role="region"
    aria-label="試合ごとのMR" tabIndex={0} onKeyDown={event => {
      if (event.key === 'Escape' && selected) close()
    }}>
    <table className="data-table mr-battle-table" aria-label={characterName + 'の試合ごとのMR'}>
      {compact ? <thead><tr>
        <th scope="col">試合</th><th scope="col">勝敗</th><th scope="col">相手キャラ</th>
        {showControl && <th scope="col">操作</th>}
        {showOpponentMr && <th scope="col">相手MR</th>}
        <th scope="col">試合後MR</th><th scope="col">増減</th>
      </tr></thead> : <thead>
        <tr>
          {headers.base.map(label => <th key={label} scope="col" rowSpan={2}>{label}</th>)}
          <th scope="colgroup" colSpan={3}>{headers.opponent}</th>
          <th scope="colgroup" colSpan={3}>{headers.rating}</th>
        </tr>
        <tr>{headers.columns.map(label => <th key={label} scope="col">{label}</th>)}</tr>
      </thead>}
      <tbody>{rows.map(row => {
        const { battle } = row
        const [match, time, result, character, control, opponentMr, before, after, change] = mrBattleCells(row)
        const open = !!battle && selected === battle
        return <Fragment key={row.match}>
          {row.gapBefore && <MrMatchGap columns={count} />}
          <tr className={battle ? 'mr-battle-toggle' : undefined} data-open={open || undefined}
            onClick={battle ? () => setSelected(open ? undefined : battle) : undefined}>
            <th scope="row">{battle ? <button type="button" ref={open ? trigger : undefined}
              aria-label={match + 'の詳細'} aria-expanded={open} aria-controls={open ? detailId : undefined}>
              {match}
            </button> : match}</th>
            {!compact && <td className="mr-battle-time">{battle ? <time dateTime={battle.playedAt}>{time}</time> : time}</td>}
            <td className="mr-battle-center">{result}</td>
            <td className="mr-battle-character">{compact && !battle ? '未取得' : character}</td>
            {showControl && <td className="mr-battle-center">{compact && battle
              ? <span aria-label={control}>{battle.opponent.control === 'classic' ? 'C' : 'M'}</span> : control}</td>}
            {showOpponentMr && <td>{opponentMr}</td>}
            {!compact && <td>{before}</td>}
            <td className="mr-battle-after">{after}</td>
            <td className="mr-battle-change" style={{ color: mrChangeColor(row.change) }}>{change}</td>
          </tr>
          {open && <tr><td colSpan={count} className="mr-battle-expanded">
            <div id={detailId} className="mr-battle-detail">
              <div className="mr-battle-heading">
                <strong><time dateTime={battle.playedAt}>{timestampLabel(battle.playedAt)}</time>　{result}　{before} → {after} MR</strong>
                <span>リプレイ再生 {matchNumber(battle.replayViews)}回</span>
                <button type="button" onClick={close}>閉じる</button>
              </div>
              <FighterComparison battle={battle} compact={width < 760} />
            </div>
          </td></tr>}
        </Fragment>
      })}</tbody>
    </table>
  </div>
}
