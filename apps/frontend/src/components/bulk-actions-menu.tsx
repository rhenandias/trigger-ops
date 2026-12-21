import { Fragment, useState, type ReactNode } from 'react'
import { ChevronDown, ListChecks, Loader2, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export interface BulkActionItem {
  key: string
  label: string
  icon?: ReactNode
  variant?: 'default' | 'destructive'
  separatorBefore?: boolean
  disabled?: boolean
  onSelect?: () => Promise<void> | void
  confirm?: {
    title: string
    description: ReactNode
    confirmLabel?: string
    busyLabel?: string
    onConfirm: () => Promise<void> | void
  }
}

export interface BulkActionsMenuProps {
  selectedCount: number
  selectionLabel?: string
  actions: BulkActionItem[]
  size?: 'default' | 'sm'
  align?: 'start' | 'end'
}

export function BulkActionsMenu({
  selectedCount,
  selectionLabel,
  actions,
  size = 'default',
  align = 'end',
}: BulkActionsMenuProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [confirmKey, setConfirmKey] = useState<string | null>(null)

  if (selectedCount <= 0 || actions.length === 0) {
    return null
  }

  const activeConfirmAction = confirmKey
    ? actions.find((a) => a.key === confirmKey)
    : undefined

  const defaultSelectionLabel =
    selectedCount === 1
      ? '1 item selecionado'
      : `${selectedCount} itens selecionados`

  const handleItemClick = async (action: BulkActionItem) => {
    if (action.confirm) {
      setConfirmKey(action.key)
      return
    }
    if (!action.onSelect) return
    setBusyKey(action.key)
    try {
      await action.onSelect()
    } finally {
      setBusyKey(null)
    }
  }

  const handleConfirm = async () => {
    if (!activeConfirmAction?.confirm) return
    setBusyKey(activeConfirmAction.key)
    try {
      await activeConfirmAction.confirm.onConfirm()
      setConfirmKey(null)
    } finally {
      setBusyKey(null)
    }
  }

  // Agrupa itens consecutivos separados por `separatorBefore`
  const groups: BulkActionItem[][] = []
  for (const action of actions) {
    if (groups.length === 0 || action.separatorBefore) {
      groups.push([action])
    } else {
      groups[groups.length - 1].push(action)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size={size}
              disabled={busyKey !== null}
              className="gap-1.5"
            >
              {busyKey !== null ? (
                <Loader2
                  className="size-4 animate-spin text-sky-600 dark:text-sky-400"
                  aria-hidden="true"
                />
              ) : (
                <ListChecks
                  className="size-4 text-sky-600 dark:text-sky-400"
                  aria-hidden="true"
                />
              )}
              <span>Ações</span>
              <Badge
                variant="secondary"
                className="h-4 min-w-4 px-1 text-[10px]"
              >
                {selectedCount}
              </Badge>
              <ChevronDown
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          }
        />
        <DropdownMenuContent align={align} className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              {selectionLabel || defaultSelectionLabel}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {groups.map((group, groupIdx) => (
            <Fragment key={group[0].key}>
              {groupIdx > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                {group.map((action) => (
                  <DropdownMenuItem
                    key={action.key}
                    variant={action.variant ?? 'default'}
                    disabled={busyKey !== null || Boolean(action.disabled)}
                    onClick={() => void handleItemClick(action)}
                  >
                    {action.icon}
                    <span>{action.label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={Boolean(activeConfirmAction?.confirm)}
        onOpenChange={(open) => {
          if (!open && busyKey === null) {
            setConfirmKey(null)
          }
        }}
      >
        {activeConfirmAction?.confirm && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {activeConfirmAction.confirm.title}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {activeConfirmAction.confirm.description}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busyKey !== null}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={busyKey !== null}
                onClick={(e) => {
                  e.preventDefault()
                  void handleConfirm()
                }}
              >
                {busyKey !== null
                  ? (activeConfirmAction.confirm.busyLabel ?? 'Processando...')
                  : (activeConfirmAction.confirm.confirmLabel ?? 'Confirmar')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  )
}

export interface BulkDeleteActionsMenuProps {
  selectedCount: number
  singularLabel: string
  pluralLabel: string
  gender?: 'f' | 'm'
  actionVerb?: string
  busyVerb?: string
  confirmDescription?: ReactNode
  size?: 'default' | 'sm'
  align?: 'start' | 'end'
  onConfirmDelete: () => Promise<void> | void
}

export function BulkDeleteActionsMenu({
  selectedCount,
  singularLabel,
  pluralLabel,
  gender = 'f',
  actionVerb = 'Excluir',
  busyVerb = 'Excluindo...',
  confirmDescription,
  size = 'default',
  align = 'end',
  onConfirmDelete,
}: BulkDeleteActionsMenuProps) {
  const selectedWordSingular = gender === 'f' ? 'selecionada' : 'selecionado'
  const selectedWordPlural = gender === 'f' ? 'selecionadas' : 'selecionados'

  const selectionLabel =
    selectedCount === 1
      ? `1 ${singularLabel} ${selectedWordSingular}`
      : `${selectedCount} ${pluralLabel} ${selectedWordPlural}`

  const menuItemLabel =
    selectedCount === 1
      ? `${actionVerb} ${selectedWordSingular}`
      : `${actionVerb} ${selectedWordPlural} (${selectedCount})`

  const confirmTitle =
    selectedCount === 1
      ? `${actionVerb} ${singularLabel} ${selectedWordSingular}?`
      : `${actionVerb} ${selectedCount} ${pluralLabel} ${selectedWordPlural}?`

  const defaultDescription =
    selectedCount === 1
      ? `O item selecionado será removido permanentemente da listagem.`
      : `Os ${selectedCount} itens selecionados serão removidos permanentemente da listagem.`

  return (
    <BulkActionsMenu
      selectedCount={selectedCount}
      selectionLabel={selectionLabel}
      size={size}
      align={align}
      actions={[
        {
          key: 'delete',
          label: menuItemLabel,
          icon: <Trash2 className="size-4" aria-hidden="true" />,
          variant: 'destructive',
          confirm: {
            title: confirmTitle,
            description: confirmDescription ?? defaultDescription,
            confirmLabel: actionVerb,
            busyLabel: busyVerb,
            onConfirm: onConfirmDelete,
          },
        },
      ]}
    />
  )
}
