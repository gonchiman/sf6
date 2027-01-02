export function ChartSaveButton({ saving, disabled, onSave }: {
  saving: boolean; disabled?: boolean; onSave: () => void
}) {
  return <button type="button" className="output-icon-button" disabled={disabled || saving} aria-busy={saving}
    aria-label="画像を保存" onClick={onSave}>
    <span className="output-icon-face" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
      </svg>
    </span>
  </button>
}
