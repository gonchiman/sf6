import { Fragment } from 'react'
import { matchNumber, mrChangeColor, mrMatchCells, mrMatchColumns, mrMatchRangeLabel, type mrMatchPage } from '../lib/mrProgress'
import { MrBattleSource, MrBattleTable, MrMatchGap } from './MrBattleTable'
import '../table.css'

type Props = ReturnType<typeof mrMatchPage> & { characterName?: string; onPage: (page: number) => void }

export function MrProgressTable({ page, pages, rows, onPage, characterName = 'ケン' }: Props) {
  const battles = rows.flatMap(row => row.battle ?? [])
  return <>
    {battles.length > 0 ? <MrBattleTable key={rows[0].match} rows={rows} characterName={characterName} />
    : <div className="data-table-scroll" role="region" aria-label="試合ごとのMR" tabIndex={0}>
      <table className="data-table mr-match-table" aria-label={`${characterName}の試合ごとのMR`}>
        <thead><tr>{mrMatchColumns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => {
          const [match, before, after, change] = mrMatchCells(row)
          return <Fragment key={row.match}>
            {row.gapBefore && <MrMatchGap columns={mrMatchColumns.length} />}
            <tr>
              <th scope="row">{match}</th>
              <td>{before}</td><td>{after}</td>
              <td style={{ color: mrChangeColor(row.change) }}>{change}</td>
            </tr>
          </Fragment>
        })}</tbody>
      </table>
    </div>}
    <div className="mr-pages">
      <span aria-live="polite">{mrMatchRangeLabel(rows[0].match, rows.at(-1)!.match)}</span>
      <div role="group" aria-label="表のページ移動">
        <button type="button" aria-label="最初のページ" disabled={page === 1} onClick={() => onPage(1)}>«</button>
        <button type="button" aria-label="前のページ" disabled={page === 1} onClick={() => onPage(page - 1)}>‹</button>
        <span aria-live="polite">{matchNumber(page)} / {matchNumber(pages)}</span>
        <button type="button" aria-label="次のページ" disabled={page === pages} onClick={() => onPage(page + 1)}>›</button>
        <button type="button" aria-label="最後のページ" disabled={page === pages} onClick={() => onPage(pages)}>»</button>
      </div>
    </div>
    {battles.length > 0 && <MrBattleSource battles={battles} />}
  </>
}
