import { AlertCircle, CheckCircle2 } from 'lucide-react'

interface AlertBannerProps {
  variant: 'success' | 'error' | 'info'
  message: string
}

const STYLES: Record<AlertBannerProps['variant'], string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  error: 'border-red-200 bg-red-50 text-red-900',
  info: 'border-slate-200 bg-slate-50 text-slate-800',
}

export function AlertBanner({ variant, message }: AlertBannerProps) {
  const Icon = variant === 'success' ? CheckCircle2 : AlertCircle

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${STYLES[variant]}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  )
}
