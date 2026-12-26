/**
 * Focuses the first DOM input matching a Laravel/client validation error key.
 */
export function focusFirstFieldError(
  errors: Record<string, string>,
  resolveElementId: (errorKey: string) => string | null,
): void {
  const keys = Object.keys(errors)
  for (const key of keys) {
    const id = resolveElementId(key)
    if (!id) continue
    const el = document.getElementById(id)
    if (el && typeof el.focus === 'function') {
      if (el.matches(':disabled')) {
        window.setTimeout(() => {
          const refreshed = document.getElementById(id)
          if (refreshed && !refreshed.matches(':disabled')) refreshed.focus()
        }, 0)
      } else {
        el.focus()
      }
      return
    }
  }
}
