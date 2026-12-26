import { createContext, useContext } from 'react'

export const ModalCloseContext = createContext<(() => void) | null>(null)

export function useModalCloseGuard(fallbackClose: () => void): () => void {
  const ctxClose = useContext(ModalCloseContext)
  return ctxClose ?? fallbackClose
}
