import { useMemo } from 'react'
import { CheckCheck, RotateCcw, Trash2 } from 'lucide-react'
import {
  BulkActionsMenu,
  type BulkActionItem,
} from '@/components/bulk-actions-menu'
import { Badge } from '@/components/ui/badge'
import { toastError, toastSuccess } from '@/components/ui/toast'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { api, type ExecutionSummary } from '@/lib/api'

export function ExecutionResolutionBadge({
  isResolved,
  resolvedAt,
  resolvedBy,
}: {
  isResolved: boolean
  resolvedAt?: string | null
  resolvedBy?: string | null
}) {
  if (!isResolved) {
    return (
      <Badge
        variant="outline"
        className="gap-1.5 bg-background text-foreground"
      >
        <span
          className="size-1.5 shrink-0 rounded-full bg-amber-500"
          aria-hidden="true"
        />
        Em aberto
      </Badge>
    )
  }

  const badge = (
    <Badge
      variant="outline"
      className="gap-1 bg-background text-foreground"
    >
      <CheckCheck
        className="size-3 text-emerald-600 dark:text-emerald-400"
        aria-hidden="true"
      />
      Resolvida
    </Badge>
  )

  if (!resolvedAt && !resolvedBy) {
    return badge
  }

  const formattedDate = resolvedAt
    ? new Date(resolvedAt).toLocaleString('pt-BR')
    : null
  const detailsText = [
    formattedDate ? `Resolvida em ${formattedDate}` : 'Resolvida',
    resolvedBy ? `por ${resolvedBy}` : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        {badge}
      </TooltipTrigger>
      <TooltipContent>{detailsText}</TooltipContent>
    </Tooltip>
  )
}

export function ExecutionBulkActionsMenu({
  selectedIds,
  visibleItems,
  size = 'default',
  onCompleted,
}: {
  selectedIds: string[]
  visibleItems: ExecutionSummary[]
  size?: 'default' | 'sm'
  onCompleted: (
    action: 'resolved' | 'reopened' | 'deleted',
    ids: string[],
  ) => Promise<void> | void
}) {
  const { hasUnresolvedOrUnknown, hasResolvedOrUnknown } = useMemo(() => {
    const visibleMap = new Map(visibleItems.map((item) => [item.id, item]))
    let unresolved = false
    let resolved = false
    for (const id of selectedIds) {
      const found = visibleMap.get(id)
      if (!found) {
        unresolved = true
        resolved = true
      } else if (found.isResolved) {
        resolved = true
      } else {
        unresolved = true
      }
    }
    return {
      hasUnresolvedOrUnknown: unresolved,
      hasResolvedOrUnknown: resolved,
    }
  }, [selectedIds, visibleItems])

  if (selectedIds.length === 0) return null

  const count = selectedIds.length

  const handleBulkResolution = async (targetResolved: boolean) => {
    try {
      const targetIds = [...selectedIds]
      const res = await api.bulkUpdateExecutionsResolution(
        targetIds,
        targetResolved,
      )
      const affected = res.updatedCount || targetIds.length
      if (targetResolved) {
        toastSuccess(
          affected === 1
            ? '1 execução marcada como resolvida.'
            : `${affected} execuções marcadas como resolvidas.`,
        )
      } else {
        toastSuccess(
          affected === 1
            ? '1 execução voltou para em aberto.'
            : `${affected} execuções voltaram para em aberto.`,
        )
      }
      await onCompleted(targetResolved ? 'resolved' : 'reopened', targetIds)
    } catch (err) {
      toastError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar as execuções selecionadas.',
      )
    }
  }

  const handleBulkDelete = async () => {
    try {
      const targetIds = [...selectedIds]
      const res = await api.bulkDeleteExecutions(targetIds)
      const affected = res.deletedCount || targetIds.length
      toastSuccess(
        affected === 1
          ? '1 execução excluída do histórico.'
          : `${affected} execuções excluídas do histórico.`,
      )
      await onCompleted('deleted', targetIds)
    } catch (err) {
      toastError(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir as execuções selecionadas.',
      )
    }
  }

  const actions: BulkActionItem[] = []

  if (hasUnresolvedOrUnknown) {
    actions.push({
      key: 'resolve',
      label: count === 1 ? 'Marcar como resolvida' : 'Marcar como resolvidas',
      icon: (
        <CheckCheck
          className="size-4 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      ),
      onSelect: () => handleBulkResolution(true),
    })
  }

  if (hasResolvedOrUnknown) {
    actions.push({
      key: 'reopen',
      label: 'Voltar para em aberto',
      icon: (
        <RotateCcw
          className="size-4 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      ),
      onSelect: () => handleBulkResolution(false),
    })
  }

  actions.push({
    key: 'delete',
    label: count === 1 ? 'Excluir selecionada' : `Excluir selecionadas (${count})`,
    icon: <Trash2 className="size-4" aria-hidden="true" />,
    variant: 'destructive',
    separatorBefore: actions.length > 0,
    confirm: {
      title:
        count === 1
          ? 'Excluir execução selecionada?'
          : `Excluir ${count} execuções selecionadas?`,
      description:
        count === 1
          ? 'O registro selecionado será removido do histórico visível.'
          : `Os ${count} registros selecionados serão removidos do histórico visível.`,
      confirmLabel: 'Excluir',
      busyLabel: 'Excluindo...',
      onConfirm: handleBulkDelete,
    },
  })

  return (
    <BulkActionsMenu
      selectedCount={count}
      selectionLabel={
        count === 1
          ? '1 execução selecionada'
          : `${count} execuções selecionadas`
      }
      size={size}
      actions={actions}
    />
  )
}
