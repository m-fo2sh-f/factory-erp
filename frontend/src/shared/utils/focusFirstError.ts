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
      el.focus()
      return
    }
  }
}
