import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  PlugZap,
  Plus,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react'
import { CredentialCatalogDialog } from '@/components/credential-catalog-dialog'
import { CustomEnvEditor } from '@/components/custom-env-editor'
import { CredentialIntegrationIcon } from '@/lib/credential-catalog'
import { BulkDeleteActionsMenu } from '@/components/bulk-actions-menu'
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from '@/components/data-list-toolbar'
import { hasActiveFilters } from '@/lib/list-filters'
import { TablePaginationBar } from '@/components/table-pagination-bar'
import { toastError, toastSuccess } from '@/components/ui/toast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ViewModeToggle, useViewMode } from '@/components/view-mode-toggle'
import { LoadingState } from '@/components/loading-state'
import { useAuth } from '@/contexts/auth-context'
import { usePersistedListFilters } from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  api,
  getCredentialEnvKeys,
  parseEnvTextToRows,
  type CredentialFieldSchema,
  type CredentialItem,
  type CredentialType,
  type CredentialTypeSchema,
} from '@/lib/api'

function isFieldVisible(
  field: CredentialFieldSchema,
  allFields: CredentialFieldSchema[],
  values: Record<string, string>,
): boolean {
  if (!field.visibleWhen) return true
  const parentField = allFields.find((f) => f.name === field.visibleWhen!.field)
  const parentVal = values[field.visibleWhen.field] ?? parentField?.defaultValue ?? ''
  return parentVal === field.visibleWhen.equals
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
}

function renderCredentialTypeBadge(type: CredentialType, item?: CredentialItem) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <CredentialIntegrationIcon type={type} className="size-5 shrink-0" />
      <Badge variant="outline">{type}</Badge>
      {type === 'POSTGRESQL' && item && (
        <>
          {String(item.metadata?.readOnly ?? 'true') !== 'false' && (
            <Badge
              variant="secondary"
              className="gap-1 text-[10px] text-emerald-700 dark:text-emerald-400"
              title="Sessão bloqueada em modo somente leitura (default_transaction_read_only=on)"
            >
              <Lock className="size-2.5" aria-hidden="true" />
              Read-Only
            </Badge>
          )}
          {String(item.metadata?.useSshTunnel || 'false') === 'true' && (
            <Badge
              variant="secondary"
              className="gap-1 text-[10px]"
              title={`Túnel SSH via ${String(item.metadata?.sshCredentialSlug || 'SSH')}`}
            >
              <Link2 className="size-2.5" aria-hidden="true" />
              SSH
            </Badge>
          )}
          {Boolean(item.metadata?.detectedVersion) && (
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              v{String(item.metadata.detectedVersion)}
            </Badge>
          )}
        </>
      )}
      {type === 'CUSTOM_ENV' && item && (() => {
        const envKeys = getCredentialEnvKeys(item)
        if (envKeys.length === 0) return null
        const visibleKeys = envKeys.slice(0, 3)
        const remainingCount = envKeys.length - visibleKeys.length
        return (
          <>
            {visibleKeys.map((envKey) => (
              <Badge
                key={envKey}
                variant="secondary"
                className="font-mono text-[10px]"
                title={`Variável injetada: $${envKey}`}
              >
                {envKey}
              </Badge>
            ))}
            {remainingCount > 0 && (
              <Badge
                variant="outline"
                className="font-mono text-[10px] text-muted-foreground"
                title={`Todas as variáveis (${envKeys.length}): ${envKeys.join(', ')}`}
              >
                +{remainingCount}
              </Badge>
            )}
          </>
        )
      })()}
    </div>
  )
}

function renderCredentialStatusBadge(item: CredentialItem) {
  if (item.lastTestStatus === 'OK') {
    return (
      <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-3" /> OK
      </Badge>
    )
  }
  if (item.lastTestStatus === 'ERROR') {
    return (
      <Badge variant="destructive" className="gap-1">
        <XCircle className="size-3" /> Erro
      </Badge>
    )
  }
  return <Badge variant="outline">Não testada</Badge>
}

interface DynamicFieldRenderContext {
  isEditMode: boolean
  canEdit: boolean
  items: CredentialItem[]
  editingId: string | null
  editingMetadata?: Record<string, unknown>
  formFields: Record<string, string>
  setFormFields: React.Dispatch<React.SetStateAction<Record<string, string>>>
  revealedSecrets: Record<string, boolean>
  setRevealedSecrets: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
}

function formatLinkedCredentialLabel(cred: CredentialItem): string {
  const statusTag =
    cred.lastTestStatus === 'OK'
      ? '✓ Verificada'
      : cred.lastTestStatus === 'ERROR'
        ? '✕ Com erro'
        : 'Não testada'
  if (cred.type === 'SSH') {
    const host = String(cred.metadata?.host || '').trim()
    const port = String(cred.metadata?.port || '22').trim()
    const user = String(cred.metadata?.username || 'root').trim()
    const target = host ? ` (${user}@${host}:${port})` : ''
    return `${cred.name}${target} — ${statusTag}`
  }
  return `${cred.name} (${cred.slug}) — ${statusTag}`
}

function renderDynamicField(field: CredentialFieldSchema, ctx: DynamicFieldRenderContext) {
  const {
    isEditMode,
    canEdit,
    items,
    editingId,
    editingMetadata,
    formFields,
    setFormFields,
    revealedSecrets,
    setRevealedSecrets,
  } = ctx

  const fieldId = `field-${field.name}`
  const helpId = field.helpText ? `help-${field.name}` : undefined
  const currentVal = formFields[field.name] ?? field.defaultValue ?? ''
  const colSpanClass = field.colSpan === 1 ? 'space-y-1.5' : 'space-y-1.5 sm:col-span-2'

  if (field.inputType === 'switch') {
    const checked = currentVal === 'true'
    return (
      <div
        key={field.name}
        className="flex items-start justify-between gap-3 rounded-lg border bg-muted/25 p-3 sm:col-span-2"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor={fieldId} className="cursor-pointer font-medium">
              {field.label}
            </Label>
            {field.name === 'readOnly' && (
              <Badge
                variant={checked ? 'secondary' : 'outline'}
                className={
                  checked
                    ? 'text-[10px] text-emerald-700 dark:text-emerald-400'
                    : 'text-[10px] text-amber-700 dark:text-amber-400'
                }
              >
                {checked ? 'Protegido (Read-Only)' : 'Escrita liberada'}
              </Badge>
            )}
          </div>
          {field.helpText && (
            <p id={helpId} className="text-xs leading-relaxed text-muted-foreground">
              {field.helpText}
            </p>
          )}
        </div>
        <Switch
          id={fieldId}
          checked={checked}
          disabled={!canEdit}
          aria-describedby={helpId}
          onCheckedChange={(next) =>
            setFormFields((prev) => ({ ...prev, [field.name]: next ? 'true' : 'false' }))
          }
        />
      </div>
    )
  }

  if (field.inputType === 'credential_select') {
    const candidates = items
      .filter(
        (c) =>
          (!field.credentialTypeFilter || c.type === field.credentialTypeFilter) &&
          c.id !== editingId,
      )
      .sort((a, b) => {
        const rank = (s: CredentialItem['lastTestStatus']) =>
          s === 'OK' ? 0 : s === 'UNTESTED' ? 1 : 2
        const diff = rank(a.lastTestStatus) - rank(b.lastTestStatus)
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      })

    const selectedCred = candidates.find((c) => c.id === currentVal)

    return (
      <div key={field.name} className={colSpanClass}>
        <Label htmlFor={fieldId}>
          {field.label}
          {field.required ? ' *' : ''}
        </Label>
        {candidates.length === 0 ? (
          <div className="rounded-md border border-dashed bg-muted/30 p-2.5 text-xs text-muted-foreground">
            Nenhuma credencial {field.credentialTypeFilter || ''} cadastrada no Hub ainda. Cadastre
            e teste uma conexão SSH primeiro para vinculá-la aqui.
          </div>
        ) : (
          <Select
            value={currentVal}
            onValueChange={(val) => {
              if (val) setFormFields((prev) => ({ ...prev, [field.name]: val }))
            }}
            disabled={!canEdit}
          >
            <SelectTrigger id={fieldId} className="w-full" aria-describedby={helpId}>
              <SelectValue placeholder="Selecione uma credencial SSH do Hub...">
                {selectedCred
                  ? formatLinkedCredentialLabel(selectedCred)
                  : 'Selecione uma credencial SSH do Hub...'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {candidates.map((cred) => (
                <SelectItem key={cred.id} value={cred.id}>
                  {formatLinkedCredentialLabel(cred)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {field.helpText && (
          <p id={helpId} className="text-xs text-muted-foreground">
            {field.helpText}
          </p>
        )}
      </div>
    )
  }

  if (field.inputType === 'select' && field.options) {
    return (
      <div key={field.name} className={colSpanClass}>
        <Label htmlFor={fieldId}>
          {field.label}
          {field.required ? ' *' : ''}
        </Label>
        <Select
          value={currentVal}
          onValueChange={(val) => {
            if (val) setFormFields((prev) => ({ ...prev, [field.name]: val }))
          }}
          disabled={!canEdit}
        >
          <SelectTrigger id={fieldId} className="w-full" aria-describedby={helpId}>
            <SelectValue>
              {field.options.find((o) => o.value === currentVal)?.label || currentVal}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {field.options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {field.helpText && (
          <p id={helpId} className="text-xs text-muted-foreground">
            {field.helpText}
          </p>
        )}
      </div>
    )
  }

  if (field.inputType === 'env_vars' || field.name === 'envText') {
    return (
      <CustomEnvEditor
        key={field.name}
        id={fieldId}
        label={field.label}
        required={field.required}
        placeholder={field.placeholder}
        helpText={field.helpText}
        value={formFields[field.name] ?? ''}
        disabled={!canEdit}
        onChange={(nextVal) =>
          setFormFields((prev) => ({ ...prev, [field.name]: nextVal }))
        }
      />
    )
  }

  if (field.inputType === 'textarea') {
    return (
      <div key={field.name} className={colSpanClass}>
        <Label htmlFor={fieldId}>
          {field.label}
          {isEditMode && field.isSecret ? ' (deixe vazio para manter atual)' : ''}
        </Label>
        <Textarea
          id={fieldId}
          name={field.name}
          placeholder={field.placeholder}
          value={formFields[field.name] ?? ''}
          onChange={(e) => setFormFields((prev) => ({ ...prev, [field.name]: e.target.value }))}
          disabled={!canEdit}
          required={field.required && (!field.isSecret || !isEditMode)}
          aria-describedby={helpId}
          className="font-mono text-xs"
          rows={4}
        />
        {field.helpText && (
          <p id={helpId} className="text-xs text-muted-foreground">
            {field.helpText}
          </p>
        )}
      </div>
    )
  }

  if (field.inputType === 'password') {
    const isRevealed = Boolean(revealedSecrets[field.name])
    const savedUriSummary =
      isEditMode &&
      field.name === 'connectionString' &&
      editingMetadata?.host &&
      editingMetadata?.database
        ? `${String(editingMetadata.username || 'postgres')}@${String(editingMetadata.host)}:${String(editingMetadata.port || '5432')}/${String(editingMetadata.database)} (sslmode: ${String(editingMetadata.sslMode || 'prefer')})`
        : null

    return (
      <div key={field.name} className={colSpanClass}>
        <Label htmlFor={fieldId}>
          {field.label}
          {isEditMode && field.isSecret ? ' (deixe vazio para manter atual)' : ''}
        </Label>
        <div className="relative">
          <Input
            id={fieldId}
            name={field.name}
            type={isRevealed ? 'text' : 'password'}
            placeholder={field.placeholder}
            value={formFields[field.name] ?? ''}
            onChange={(e) => setFormFields((prev) => ({ ...prev, [field.name]: e.target.value }))}
            disabled={!canEdit}
            required={field.required && (!field.isSecret || !isEditMode)}
            aria-describedby={helpId}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="pr-9 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() =>
              setRevealedSecrets((prev) => ({ ...prev, [field.name]: !prev[field.name] }))
            }
            aria-pressed={isRevealed}
            aria-label={isRevealed ? `Ocultar ${field.label}` : `Mostrar ${field.label}`}
            className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {isRevealed ? (
              <EyeOff className="size-3.5" aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
        {savedUriSummary && (
          <p className="font-mono text-[11px] text-muted-foreground">
            Destino atual salvo no cofre: {savedUriSummary}
          </p>
        )}
        {field.helpText && (
          <p id={helpId} className="text-xs text-muted-foreground">
            {field.helpText}
          </p>
        )}
      </div>
    )
  }

  const isTechnicalField = field.name !== 'description'

  return (
    <div key={field.name} className={colSpanClass}>
      <Label htmlFor={fieldId}>
        {field.label}
        {field.required ? ' *' : ''}
      </Label>
      <Input
        id={fieldId}
        name={field.name}
        type={field.inputType}
        placeholder={field.placeholder}
        value={currentVal}
        onChange={(e) => setFormFields((prev) => ({ ...prev, [field.name]: e.target.value }))}
        disabled={!canEdit}
        required={field.required && !field.isSecret}
        aria-describedby={helpId}
        {...(isTechnicalField
          ? { autoCorrect: 'off', autoCapitalize: 'none', spellCheck: false }
          : {})}
      />
      {field.helpText && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {field.helpText}
        </p>
      )}
    </div>
  )
}

export function CredentialsPage() {
  const { user } = useAuth()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  const [schemas, setSchemas] = useState<CredentialTypeSchema[]>([])
  const [items, setItems] = useState<CredentialItem[]>([])
  const [sshCredentials, setSshCredentials] = useState<CredentialItem[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [viewMode, setViewMode] = useViewMode('credentials', 'table')
  const [loading, setLoading] = useState(true)
  const {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    page,
    setPage,
    perPage,
    setPerPage,
  } = usePersistedListFilters('credentials')

  // Modal do catálogo de integrações
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [catalogFromForm, setCatalogFromForm] = useState(false)

  // Modal expandido (criação ou edição + teste)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<CredentialItem | null>(null)
  const [modalTab, setModalTab] = useState<'config' | 'test'>('config')
  const [formType, setFormType] = useState<CredentialType>('SSH')
  const [formSlug, setFormSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [formName, setFormName] = useState('')
  const [formFields, setFormFields] = useState<Record<string, string>>({})
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false)

  // Teste dentro do modal
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    message: string
    testedAt: string
  } | null>(null)

  const loadAuxData = async () => {
    try {
      const [schemaList, sshRes] = await Promise.all([
        api.getCredentialTypes(),
        api.listCredentials({ type: 'SSH', perPage: 500 }),
      ])
      setSchemas(schemaList)
      setSshCredentials(sshRes.items)
    } catch {
      // silencioso
    }
  }

  const loadCredentials = async () => {
    setLoading(true)
    try {
      const credRes = await api.listCredentials({
        type: (filterValues.type as CredentialType) || undefined,
        testStatus: filterValues.testStatus || undefined,
        search: search.trim() || undefined,
        page,
        perPage,
      })
      setItems(credRes.items)
      setTotalItems(credRes.total)
      setTotalPages(credRes.totalPages)
      if (credRes.page !== page) {
        setPage(credRes.page)
      }
      return credRes.items
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao carregar credenciais.')
      return []
    } finally {
      setLoading(false)
    }
  }

  const loadData = async () => {
    const [credList] = await Promise.all([loadCredentials(), loadAuxData()])
    return credList
  }

  useEffect(() => {
    void loadAuxData()
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCredentials()
    }, 150)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filterValues, page, perPage])

  const activeSchema = schemas.find((s) => s.type === formType)

  const filterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'type',
        label: 'Tipo',
        allLabel: 'Todos os tipos',
        options:
          schemas.length > 0
            ? schemas.map((s) => ({ value: s.type, label: s.label }))
            : Array.from(new Set(items.map((i) => i.type))).map((t) => ({
                value: t,
                label: t,
              })),
      },
      {
        key: 'testStatus',
        label: 'Status do teste',
        allLabel: 'Qualquer status',
        options: [
          { value: 'OK', label: 'OK' },
          { value: 'ERROR', label: 'Erro' },
          { value: 'UNTESTED', label: 'Não testada' },
        ],
      },
    ],
    [schemas, items],
  )

  const filteredItems = items
  const modalCandidateItems = useMemo(() => {
    const byId = new Map<string, CredentialItem>()
    for (const c of sshCredentials) byId.set(c.id, c)
    for (const c of items) byId.set(c.id, c)
    return Array.from(byId.values())
  }, [sshCredentials, items])

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues))
  const visibleIds = useMemo(() => filteredItems.map((item) => item.id), [filteredItems])
  const {
    selectedIds,
    selectedCount,
    isSelected,
    toggleOne,
    toggleAllVisible,
    allVisibleSelected,
    someVisibleSelected,
    removeSelected,
    removeManySelected,
    clearSelection,
  } = useRowSelection(visibleIds, 'credentials')

  const openCreate = () => {
    setEditing(null)
    setModalTab('config')
    setFormType('SSH')
    setFormSlug('')
    setSlugTouched(false)
    setFormName('')
    setFormFields({})
    setRevealedSecrets({})
    setTestResult(null)
    setCatalogFromForm(false)
    setCatalogOpen(true)
  }

  const openCatalogFromForm = () => {
    setDialogOpen(false)
    setCatalogFromForm(true)
    setCatalogOpen(true)
  }

  const handleSelectIntegrationFromCatalog = (type: CredentialType) => {
    setCatalogOpen(false)
    setEditing(null)
    setModalTab('config')
    if (catalogFromForm) {
      if (type !== formType) {
        setFormType(type)
        setFormFields({})
      }
    } else {
      setFormType(type)
      setFormSlug('')
      setSlugTouched(false)
      setFormName('')
      setFormFields({})
    }
    setTestResult(null)
    setRevealedSecrets({})
    setCatalogFromForm(false)
    setDialogOpen(true)
  }

  const openCredentialModal = (item: CredentialItem, initialTab: 'config' | 'test' = 'config') => {
    setEditing(item)
    setModalTab(initialTab)
    setFormType(item.type)
    setFormSlug(item.slug)
    setSlugTouched(true)
    setFormName(item.name)
    const initial: Record<string, string> = {}
    for (const [k, v] of Object.entries(item.metadata || {})) {
      if (k === 'envKeys') continue
      initial[k] = String(v ?? '')
    }
    if (item.type === 'CUSTOM_ENV' && typeof item.envText === 'string') {
      initial.envText = item.envText
    }
    setFormFields(initial)
    setRevealedSecrets({})
    setTestResult(null)
    setDialogOpen(true)
  }

  const handleNameChange = (nextName: string) => {
    setFormName(nextName)
    if (!editing && !slugTouched) {
      setFormSlug(slugify(nextName))
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeSchema) return
    setSaving(true)

    const metadata: Record<string, unknown> = {}
    const secrets: Record<string, unknown> = {}

    for (const field of activeSchema.fields) {
      const visible = isFieldVisible(field, activeSchema.fields, formFields)
      const val = formFields[field.name] ?? field.defaultValue ?? ''
      const isCustomEnvField = field.inputType === 'env_vars' || field.name === 'envText'

      if (visible && isCustomEnvField) {
        const parsedEnv = parseEnvTextToRows(val)
        if (field.required && parsedEnv.length === 0) {
          setSaving(false)
          toastError('Informe ao menos uma variável no formato CHAVE=VALOR.')
          document.getElementById(`field-${field.name}`)?.focus()
          return
        }
        secrets[field.name] = val
        continue
      }

      if (visible && field.required && (!field.isSecret || !editing) && val.trim() === '') {
        setSaving(false)
        toastError(`Preencha o campo obrigatório "${field.label}".`)
        document.getElementById(`field-${field.name}`)?.focus()
        return
      }
      if (field.isSecret) {
        if (visible && val.trim() !== '') secrets[field.name] = val
      } else if (visible) {
        metadata[field.name] = val
      }
    }

    try {
      if (editing) {
        const updated = await api.updateCredential(editing.id, {
          slug: formSlug.trim().toLowerCase(),
          name: formName.trim(),
          tags: [],
          metadata,
          secrets: Object.keys(secrets).length > 0 ? secrets : undefined,
        })
        await loadData()
        setEditing(updated)
        toastSuccess('Credencial atualizada com sucesso.')
      } else {
        await api.createCredential({
          slug: formSlug.trim().toLowerCase(),
          name: formName.trim(),
          type: formType,
          tags: [],
          metadata,
          secrets,
        })
        setDialogOpen(false)
        await loadData()
        toastSuccess('Credencial criada com sucesso.')
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao salvar credencial.')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    if (!editing) return
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testCredential(editing.id)
      setTestResult({ ok: res.ok, message: res.message, testedAt: res.testedAt })
      const list = await loadData()
      const refreshed = list.find((c) => c.id === editing.id)
      if (refreshed) setEditing(refreshed)
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Falha ao testar credencial.',
        testedAt: new Date().toISOString(),
      })
    } finally {
      setTesting(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await api.deleteCredential(id)
      removeSelected(id)
      if (editing?.id === id) {
        setDialogOpen(false)
        setEditing(null)
      }
      await loadData()
      toastSuccess('Credencial removida com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover credencial.')
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    const targetIds = [...selectedIds]
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteCredential(id)),
    )
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targetIds.length - succeededIds.length

    if (succeededIds.length > 0) {
      removeManySelected(succeededIds)
      if (editing && succeededIds.includes(editing.id)) {
        setDialogOpen(false)
        setEditing(null)
      }
      await loadData()
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? '1 credencial removida com sucesso.'
          : `${succeededIds.length} credenciais removidas com sucesso.`,
      )
    } else {
      toastError(
        `Não foi possível remover ${failedCount} de ${targetIds.length} credencial(is).`,
      )
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Hub de Credenciais</h1>
          <p className="text-sm text-muted-foreground">
            Cofre centralizado e criptografado (AES-256-GCM) para credenciais.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          {canEdit && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-2 size-4" />
              Nova Credencial
            </Button>
          )}
        </div>
      </div>

      <DataListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome ou slug..."
        filters={filterDefinitions}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        selectedCount={selectedCount}
        onClearSelection={clearSelection}
        toolbarActions={
          canEdit ? (
            <BulkDeleteActionsMenu
              selectedCount={selectedCount}
              singularLabel="credencial"
              pluralLabel="credenciais"
              gender="f"
              confirmDescription={
                selectedCount === 1
                  ? 'A credencial selecionada será removida das listagens e deixará de ser injetada em novas execuções.'
                  : `As ${selectedCount} credenciais selecionadas serão removidas das listagens e deixarão de ser injetadas em novas execuções.`
              }
              onConfirmDelete={handleBulkDelete}
            />
          ) : undefined
        }
      />

      {viewMode === 'table' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Credenciais cadastradas ({totalItems.toLocaleString('pt-BR')})
            </CardTitle>
            <CardDescription>
              Clique em uma credencial para editar parâmetros, rotacionar segredos ou testar a conexão.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allVisibleSelected}
                      indeterminate={someVisibleSelected}
                      onCheckedChange={() => toggleAllVisible()}
                      disabled={loading || filteredItems.length === 0}
                      aria-label="Selecionar todas as credenciais listadas"
                    />
                  </TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Slug</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Status do Teste</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : filteredItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      {isFiltering
                        ? 'Nenhuma credencial encontrada para a busca ou filtros aplicados.'
                        : 'Nenhuma credencial cadastrada ainda.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItems.map((item) => (
                    <TableRow
                      key={item.id}
                      data-state={isSelected(item.id) ? 'selected' : undefined}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => openCredentialModal(item, 'config')}
                    >
                      <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected(item.id)}
                          onCheckedChange={(checked) => toggleOne(item.id, Boolean(checked))}
                          aria-label={`Selecionar credencial ${item.name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <KeyRound className="size-4 text-amber-600 dark:text-amber-400" />
                          <span>{item.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {item.slug}
                      </TableCell>
                      <TableCell>{renderCredentialTypeBadge(item.type, item)}</TableCell>
                      <TableCell>{renderCredentialStatusBadge(item)}</TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1.5">
                          {canEdit && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openCredentialModal(item, 'test')}
                            >
                              <PlugZap className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                              Testar
                            </Button>
                          )}
                          <Button size="sm" onClick={() => openCredentialModal(item, 'config')}>
                            Configurar
                          </Button>
                          {canEdit && (
                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Remover credencial"
                                    title="Remover credencial"
                                  >
                                    <Trash2 className="size-4 text-destructive" />
                                  </Button>
                                }
                              />
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Remover credencial?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    A credencial <strong>{item.name}</strong> será removida das listagens e deixará de ser injetada em novas execuções.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDelete(item.id)}>
                                    Remover
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            <TablePaginationBar
              total={totalItems}
              page={page}
              perPage={perPage}
              totalPages={totalPages}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              disabled={loading}
            />
          </CardContent>
        </Card>
      ) : loading ? (
        <LoadingState />
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {isFiltering
              ? 'Nenhuma credencial encontrada para a busca ou filtros aplicados.'
              : 'Nenhuma credencial cadastrada ainda.'}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => (
            <Card
              key={item.id}
              className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                isSelected(item.id) ? 'ring-2 ring-primary/40' : ''
              }`}
              onClick={() => openCredentialModal(item, 'config')}
            >
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={isSelected(item.id)}
                        onCheckedChange={(checked) => toggleOne(item.id, Boolean(checked))}
                        aria-label={`Selecionar credencial ${item.name}`}
                      />
                    </div>
                    <KeyRound className="size-4 text-amber-600 dark:text-amber-400" />
                    <CardTitle className="text-base">{item.name}</CardTitle>
                  </div>
                  {renderCredentialStatusBadge(item)}
                </div>
                <CardDescription className="font-mono text-xs">{item.slug}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {renderCredentialTypeBadge(item.type, item)}
                </div>
              </CardContent>

              <CardFooter
                className="flex items-center justify-between gap-2 border-t pt-4"
                onClick={(e) => e.stopPropagation()}
              >
                {canEdit ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openCredentialModal(item, 'test')}
                  >
                    <PlugZap className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                    Testar
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <Button size="sm" onClick={() => openCredentialModal(item, 'config')}>
                    Configurar
                  </Button>
                  {canEdit && (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Remover credencial"
                            title="Remover credencial"
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover credencial?</AlertDialogTitle>
                          <AlertDialogDescription>
                            A credencial <strong>{item.name}</strong> será removida das listagens e deixará de ser injetada em novas execuções.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(item.id)}>
                            Remover
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {viewMode !== 'table' && filteredItems.length > 0 && (
        <TablePaginationBar
          total={totalItems}
          page={page}
          perPage={perPage}
          totalPages={totalPages}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
          disabled={loading}
        />
      )}

      {/* Modal Catálogo de Integrações */}
      <CredentialCatalogDialog
        open={catalogOpen}
        onOpenChange={(nextOpen) => {
          setCatalogOpen(nextOpen)
          if (!nextOpen) {
            if (catalogFromForm) {
              setCatalogFromForm(false)
              setDialogOpen(true)
            }
          }
        }}
        schemas={schemas}
        selectedType={catalogFromForm ? formType : null}
        onSelectType={handleSelectIntegrationFromCatalog}
      />

      {/* Modal Expandido: Configurações e Teste de Conexão */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          className={`max-h-[90vh] overflow-y-auto ${
            (editing ? editing.type : formType) === 'CUSTOM_ENV'
              ? 'sm:max-w-3xl'
              : 'sm:max-w-2xl'
          }`}
        >
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <div className="flex items-center gap-2.5">
                <CredentialIntegrationIcon
                  type={editing ? editing.type : formType}
                  className="size-4"
                  wrapperClassName="size-8 rounded-lg"
                />
                <DialogTitle>{editing ? editing.name : 'Nova credencial'}</DialogTitle>
              </div>
              {editing && renderCredentialStatusBadge(editing)}
            </div>
            <DialogDescription>
              {editing
                ? `${editing.type} · ${editing.slug}`
                : activeSchema?.description || 'Preencha os campos da integração selecionada.'}
            </DialogDescription>
          </DialogHeader>

          {editing ? (
            <Tabs
              value={modalTab}
              onValueChange={(v) => setModalTab(v as 'config' | 'test')}
              className="space-y-4"
            >
              <TabsList className="w-full md:grid md:grid-cols-2">
                <TabsTrigger value="config">Configurações</TabsTrigger>
                <TabsTrigger value="test">Testar Conexão</TabsTrigger>
              </TabsList>

              <TabsContent value="config">
                <form onSubmit={handleSave} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cred-name">Nome</Label>
                      <Input
                        id="cred-name"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        disabled={!canEdit}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cred-slug">Slug (alias único)</Label>
                      <Input
                        id="cred-slug"
                        value={formSlug}
                        onChange={(e) => setFormSlug(e.target.value)}
                        disabled={!canEdit}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {activeSchema?.fields
                      .filter((field) => isFieldVisible(field, activeSchema.fields, formFields))
                      .map((field) =>
                        renderDynamicField(field, {
                          isEditMode: true,
                          canEdit,
                          items: modalCandidateItems,
                          editingId: editing.id,
                          editingMetadata: editing.metadata,
                          formFields,
                          setFormFields,
                          revealedSecrets,
                          setRevealedSecrets,
                        }),
                      )}
                  </div>

                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                      Fechar
                    </Button>
                    {canEdit && (
                      <Button type="submit" disabled={saving}>
                        <Save className="mr-2 size-4" />
                        {saving ? 'Salvando...' : 'Salvar alterações'}
                      </Button>
                    )}
                  </DialogFooter>
                </form>
              </TabsContent>

              <TabsContent value="test" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Executa uma validação real de conectividade a partir do container utilizando a credencial criptografada armazenada no cofre.
                </p>

                <Button
                  type="button"
                  className="w-full"
                  disabled={!canEdit || testing}
                  onClick={handleTest}
                >
                  {testing ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <PlugZap className="mr-2 size-4" />
                  )}
                  {testing ? 'Testando conexão...' : 'Executar teste de conexão'}
                </Button>

                {testResult && (
                  <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        variant={testResult.ok ? 'secondary' : 'destructive'}
                        className={testResult.ok ? 'text-emerald-700 dark:text-emerald-400' : ''}
                      >
                        {testResult.ok ? 'Conexão validada' : 'Falha na conexão'}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {new Date(testResult.testedAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed">
                      {testResult.message}
                    </pre>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Tipo de integração</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="h-auto px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                    onClick={openCatalogFromForm}
                  >
                    <LayoutGrid className="mr-1.5 size-3.5" aria-hidden="true" />
                    Ver todas as integrações
                  </Button>
                </div>
                <Select
                  value={formType}
                  onValueChange={(val) => {
                    if (val) {
                      setFormType(val as CredentialType)
                      setFormFields({})
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{activeSchema?.label || formType}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {schemas.map((s) => (
                      <SelectItem key={s.type} value={s.type}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cred-name">Nome</Label>
                  <Input
                    id="cred-name"
                    placeholder="Ex: Servidor Portainer Prod"
                    value={formName}
                    onChange={(e) => handleNameChange(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cred-slug">Slug (alias único)</Label>
                  <Input
                    id="cred-slug"
                    placeholder="Ex: ssh-portainer-prod"
                    value={formSlug}
                    onChange={(e) => {
                      setSlugTouched(true)
                      setFormSlug(e.target.value)
                    }}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {activeSchema?.fields
                  .filter((field) => isFieldVisible(field, activeSchema.fields, formFields))
                  .map((field) =>
                    renderDynamicField(field, {
                      isEditMode: false,
                      canEdit: true,
                      items: modalCandidateItems,
                      editingId: null,
                      formFields,
                      setFormFields,
                      revealedSecrets,
                      setRevealedSecrets,
                    }),
                  )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                  <Save className="mr-2 size-4" />
                  {saving ? 'Salvando...' : 'Salvar credencial'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
