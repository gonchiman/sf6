const timestampFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short',
})

export function timestampLabel(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : `${timestampFormat.format(date)} JST`
}
