import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

interface LoadingStateProps {
  className?: string
  compact?: boolean
}

export function LoadingState({ className, compact = false }: LoadingStateProps) {
  return (
    <div
      className={cn(
        'flex w-full items-center justify-center',
        compact ? 'py-8' : 'min-h-[200px] py-12',
        className,
      )}
    >
      <Spinner className="size-6 text-muted-foreground" aria-label="Carregando" />
    </div>
  )
}
