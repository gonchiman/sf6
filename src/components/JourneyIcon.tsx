import type { MenuPage } from '../lib/navigation'

export function JourneyIcon({ page }: { page: MenuPage }) {
  return <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24"
    stroke="currentColor" fill="none" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {page === 'home' && <path d="M2.5 10 12 2.8 21.5 10M5 8.5V21h5v-7h4v7h5V8.5" />}
    {page === 'mr-progress' && <>
      <path d="M3.5 3v17.5H21" />
      <path d="m6.5 15 4.6-5 3.6 2.6 6-7M15.7 5.6h5v5" />
    </>}
    {page === 'skill-progress' && <>
      <path d="M12 2 22 9l-4 12H6L2 9Z" />
      <path d="m12 6 6.3 4.4-4.1 6.5-6.1 1-1.6-7Z" fill="currentColor" fillOpacity=".16" />
    </>}
    {page === 'hadoken-lab' && <>
      <path d="M2 7.2C8 8.4 11 4 15 5.2A7.2 7.2 0 1 1 12.5 19c-3-.6-4.7-2-9.5-1.8l4.5-3.3L1.7 12l6.8-1.6Z" />
      <path d="M13 9.6c3.5-2.9 7.7 2.7 3.5 5.5-2 1.2-4 .2-5.8-.8" />
    </>}
    {page === 'archive' && <path d="M3 4h18v4H3zM4.5 8v12H19.5V8M10 12h4" />}
  </svg>
}

export function LinkArrow() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12h16m-6-6 6 6-6 6" />
  </svg>
}
