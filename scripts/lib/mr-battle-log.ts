import { isMrTarget } from '../../src/lib/mrHistoryFile.ts'
import { parseBattleLog, type BattleFighter, type BattleLog } from '../../src/lib/mrBattleLog.ts'

export {
  parseBattleLog, battleRatings, battleGaps, mergeBattleLogs, type BattleFighter, type BattleMatch, type BattleLog,
} from '../../src/lib/mrBattleLog.ts'

// Transcribe the ranked list in screen order, newest first, without opening match details.
// The rating shown by the next match is the previous match's closing rating.
export function parseBattleList(text: string): BattleLog {
  const [meta, ...rows] = text.replace(/^\uFEFF/, '').replace(/(?:\r?\n)+$/, '').split(/\r?\n/)
  const [mode, playerId, character, observedAt, latestMr, ...extra] = meta.split('\t')
  if (mode !== 'ranked' || !isMrTarget({ playerId, character }) || extra.length ||
      !/^\d{1,4}$/.test(latestMr ?? '') || !rows.length) {
    throw new Error('TSVの先頭行に対戦モード・ユーザーコード・キャラ・確認日時・最終MRを指定してください。')
  }
  let after = Number(latestMr)
  const matches = rows.map((line, i) => {
    const fields = line.split('\t')
    const [time, side, outcome, views] = fields
    if (fields.length !== 16 || !/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/.test(time) ||
        !['L', 'R'].includes(side) || !['WIN', 'LOSE', 'DRAW'].includes(outcome) || !/^\d+$/.test(views)) {
      throw new Error(`TSVの${i + 2}行目の項目数、対戦日時、表示位置、勝敗、再生回数を確認してください。`)
    }
    function readFighter(offset: number): BattleFighter {
      const [name, character, control, rank, platform, mr] = fields.slice(offset)
      if (!['C', 'M'].includes(control) || !/^\d{1,4}$/.test(mr)) {
        throw new Error(`TSVの${i + 2}行目の操作タイプ・MRを確認してください。`)
      }
      return { name, character, control: control === 'C' ? 'classic' : 'modern', rank, platform, mr: Number(mr) }
    }
    const player = readFighter(side === 'L' ? 4 : 10)
    const opponent = readFighter(side === 'L' ? 10 : 4)
    const mrAfter = after
    after = player.mr
    return {
      playedAt: time.replaceAll('/', '-').replace(' ', 'T') + '+09:00', observedAt, mode,
      side: side === 'L' ? 'left' : 'right', result: outcome === 'WIN' ? 'win' : outcome === 'LOSE' ? 'loss' : 'draw',
      replayViews: Number(views), player, opponent, mrAfter,
    }
  })
  return parseBattleLog({ schemaVersion: 1, playerId, character,
    source: `https://www.streetfighter.com/6/buckler/ja-jp/profile/${playerId}/battlelog/rank`, matches: matches.reverse() })
}
