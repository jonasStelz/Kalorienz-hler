import { backupFileName, BackupError, createBackup, markBackup, parseBackup, restoreBackup, type Backup } from '../data/backup'
import { getSetting } from '../data/db'
import { button, confirmButton, h, iconButton } from './dom'
import { header } from './labels'
import { back, refresh, type View } from './router'

const count = (backup: Backup) => {
  const { entries, products, recipes, fasts, weights } = backup.data
  return `Tagebucheinträge: ${entries.length}, Lebensmittel: ${products.length}, Rezepte: ${recipes.length}, Fastenzeiten: ${fasts.length}, Gewichte: ${weights.length}`
}

let restored = ''

export async function backupView(): Promise<View> {
  const last = await getSetting<number | null>('lastBackup', null)
  // Prepared in advance: iOS only opens the share sheet directly after a tap.
  const backup = await createBackup()
  const file = new File([JSON.stringify(backup)], backupFileName(), { type: 'application/json' })
  const status = h('p', { role: 'status' })
  const done = async (text: string) => { await markBackup(); status.textContent = text }

  const download = () => {
    const link = h('a', { href: URL.createObjectURL(file), download: file.name })
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    void done('Die Datei wurde an den Browser übergeben. Schau nach, ob sie unter „Downloads“ liegt.')
  }
  const share = async () => {
    try {
      await navigator.share({ files: [file] })
      await done('Sicherung geteilt.')
    } catch (error) {
      if ((error as Error).name !== 'AbortError') download()
    }
  }
  // Chrome on Android reports that it can share JSON files, but then refuses them.
  const canShare = !/Android/.test(navigator.userAgent) && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })

  const preview = h('div', { 'aria-live': 'polite' }, restored && h('p', { className: 'notice' }, restored))
  restored = ''
  const restore = async (loaded: Backup, mode: 'merge' | 'replace') => {
    try {
      await restoreBackup(loaded, mode)
      restored = mode === 'merge' ? 'Die Sicherung wurde hinzugefügt.' : 'Der Stand der Sicherung wurde hergestellt.'
      // Also rebuilds the export file, which is out of date now.
      refresh()
    } catch (error) {
      preview.replaceChildren(h('p', { className: 'error' }, `Der Import ist fehlgeschlagen, es wurde nichts geändert. ${String((error as Error).message)}`))
    }
  }
  const load = async (chosen: File) => {
    try {
      const loaded = parseBackup(await chosen.text())
      const date = new Date(loaded.exportedAt)
      preview.replaceChildren(h('div', { className: 'notice' },
        h('strong', {}, Number.isNaN(date.getTime()) ? 'Sicherung' : `Sicherung vom ${date.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`),
        h('p', {}, count(loaded)),
        h('div', { className: 'stack' },
          button('Hinzufügen', () => void restore(loaded, 'merge'), 'primary'),
          confirmButton('Alles ersetzen', 'Alles am Gerät löschen und ersetzen?', () => void restore(loaded, 'replace'))),
        h('p', { className: 'muted' }, 'Gleiche Einträge werden überschrieben.')))
    } catch (error) {
      preview.replaceChildren(h('p', { className: 'error' }, error instanceof BackupError ? error.message : 'Die Datei ließ sich nicht lesen.'))
    }
  }
  const picker = h('input', { type: 'file', className: 'visually-hidden', onchange: () => {
    const chosen = picker.files?.[0]
    picker.value = ''
    if (chosen) void load(chosen)
  } })

  return {
    element: h('main', {}, header('Sicherung', back),
      h('p', {}, 'Deine Daten liegen nur auf diesem Handy.'),
      h('p', { className: 'muted' }, last ? `Letzte Sicherung: ${new Date(last).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Noch keine Sicherung'),
      h('section', { className: 'card' }, h('h2', {}, 'Sichern'), h('p', {}, count(backup)),
        h('div', { className: 'stack' }, canShare && iconButton('save', 'Sichern', () => void share(), 'primary'), iconButton('save', 'Als Datei speichern', download, canShare ? '' : 'primary')), status,
        h('p', { className: 'muted' }, 'Nicht verschlüsselt, enthält auch Körperdaten.')),
      h('section', { className: 'card' }, h('h2', {}, 'Wiederherstellen'), h('div', { className: 'stack' }, iconButton('reload', 'Datei wählen', () => picker.click())), picker, preview)),
  }
}
