import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Palette,
  Paperclip,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react'
import { BulkDeleteActionsMenu } from '@/components/bulk-actions-menu'
import { DataListToolbar, SelectionCountBadge } from '@/components/data-list-toolbar'
import { matchesSearchQuery } from '@/lib/list-filters'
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
  DialogTrigger,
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
import { TablePaginationBar } from '@/components/table-pagination-bar'
import { useAuth } from '@/contexts/auth-context'
import {
  paginateClientList,
  usePersistedListFilters,
  usePersistedTablePagination,
} from '@/contexts/list-state-context'
import {
  defaultLoginLogoDark,
  defaultLoginLogoLight,
  defaultSquareLogo,
  useBranding,
} from '@/contexts/branding-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  COLOR_THEMES,
  DEFAULT_COLOR_THEME,
  type ColorThemeId,
} from '@/lib/color-themes'
import {
  api,
  type ApiKeyItem,
  type ArtifactExtensionRule,
  type ArtifactSettingsConfig,
  type AttachmentSettingsConfig,
  type CreatedApiKey,
  type ManagedUser,
  type PromptTemplateConfig,
  type UserRole,
} from '@/lib/api'

const CLIENT_EXTENSION_HINTS: Record<
  string,
  { label: string; mimeType: string; isBinary: boolean }
> = {
  '.md': { label: 'Documento Markdown', mimeType: 'text/markdown', isBinary: false },
  '.csv': { label: 'Tabela CSV', mimeType: 'text/csv', isBinary: false },
  '.tsv': { label: 'Tabela TSV', mimeType: 'text/tab-separated-values', isBinary: false },
  '.json': { label: 'Dados JSON', mimeType: 'application/json', isBinary: false },
  '.jsonl': { label: 'JSON Lines (NDJSON)', mimeType: 'application/x-ndjson', isBinary: false },
  '.sql': { label: 'Script / Consulta SQL', mimeType: 'application/sql', isBinary: false },
  '.txt': { label: 'Texto Puro', mimeType: 'text/plain', isBinary: false },
  '.log': { label: 'Arquivo de Log', mimeType: 'text/plain', isBinary: false },
  '.yaml': { label: 'Configuração YAML', mimeType: 'application/yaml', isBinary: false },
  '.yml': { label: 'Configuração YML', mimeType: 'application/yaml', isBinary: false },
  '.xml': { label: 'Documento XML', mimeType: 'application/xml', isBinary: false },
  '.html': { label: 'Documento HTML', mimeType: 'text/html', isBinary: false },
  '.svg': { label: 'Gráfico Vetorial SVG', mimeType: 'image/svg+xml', isBinary: false },
  '.xlsx': {
    label: 'Planilha Excel (XLSX)',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    isBinary: true,
  },
  '.docx': {
    label: 'Documento Word (DOCX)',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    isBinary: true,
  },
  '.pdf': { label: 'Documento PDF', mimeType: 'application/pdf', isBinary: true },
  '.png': { label: 'Imagem PNG', mimeType: 'image/png', isBinary: true },
  '.jpg': { label: 'Imagem JPEG', mimeType: 'image/jpeg', isBinary: true },
  '.jpeg': { label: 'Imagem JPEG', mimeType: 'image/jpeg', isBinary: true },
  '.webp': { label: 'Imagem WebP', mimeType: 'image/webp', isBinary: true },
  '.gif': { label: 'Imagem GIF', mimeType: 'image/gif', isBinary: true },
  '.zip': { label: 'Arquivo Compactado ZIP', mimeType: 'application/zip', isBinary: true },
  '.parquet': {
    label: 'Dados Apache Parquet',
    mimeType: 'application/vnd.apache.parquet',
    isBinary: true,
  },
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  OPERATOR: 'Operador',
  VIEWER: 'Visualizador',
}

const ROLE_OPTION_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrador (acesso total)',
  OPERATOR: 'Operador (automações e execuções)',
  VIEWER: 'Visualizador (somente leitura)',
}

export function SettingsPage() {
  const { user: currentUser } = useAuth()
  const { branding, colorTheme, loadingBranding, updateBranding } = useBranding()
  const [searchParams, setSearchParams] = useSearchParams()
  const isAdmin = currentUser?.role === 'ADMIN'
  const currentUserId = currentUser?.userId || currentUser?.id
  const initialTab = searchParams.get('tab') || 'api-keys'
  const [activeTab, setActiveTab] = useState<string>(initialTab)

  useEffect(() => {
    const urlTab = searchParams.get('tab') || 'api-keys'
    if (urlTab !== activeTab) {
      setActiveTab(urlTab)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Estado Identidade Visual (White Label)
  const [brandingSubTab, setBrandingSubTab] = useState<'logos' | 'colors'>('logos')
  const [savingBrandingSlot, setSavingBrandingSlot] = useState<
    'colorTheme' | 'showLogin' | 'loginLogo' | 'menuExpanded' | 'menuCollapsed' | null
  >(null)
  const loginLogoInputRef = useRef<HTMLInputElement | null>(null)
  const menuExpandedInputRef = useRef<HTMLInputElement | null>(null)
  const menuCollapsedInputRef = useRef<HTMLInputElement | null>(null)

  // Estado Prompt Global
  const [promptConfig, setPromptConfig] = useState<PromptTemplateConfig | null>(null)
  const [promptDraft, setPromptDraft] = useState('')
  const [loadingPrompt, setLoadingPrompt] = useState(true)
  const [savingPrompt, setSavingPrompt] = useState(false)
  const promptRef = useRef<HTMLTextAreaElement | null>(null)

  // Estado Artefatos (Extensões permitidas e tamanho máximo)
  const [artifactsSettings, setArtifactsSettings] = useState<ArtifactSettingsConfig | null>(null)
  const [loadingArtifactsSettings, setLoadingArtifactsSettings] = useState(true)
  const [savingArtifactsSettings, setSavingArtifactsSettings] = useState(false)
  const [maxSizeDraft, setMaxSizeDraft] = useState('25')
  const [newExtInput, setNewExtInput] = useState('')
  const [newExtLabel, setNewExtLabel] = useState('')
  const [newExtMime, setNewExtMime] = useState('text/plain')
  const [newExtBinary, setNewExtBinary] = useState<'text' | 'binary'>('text')
  const {
    search: extensionSearch,
    setSearch: setExtensionSearch,
    page: artExtPage,
    setPage: setArtExtPage,
    perPage: artExtPerPage,
    setPerPage: setArtExtPerPage,
  } = usePersistedListFilters('settings_artifact_extensions')

  // Estado Anexos de Entrada (Retenção, tamanho máximo e extensões permitidas)
  const [attachmentsSettings, setAttachmentsSettings] = useState<AttachmentSettingsConfig | null>(
    null,
  )
  const [loadingAttachmentsSettings, setLoadingAttachmentsSettings] = useState(true)
  const [savingAttachmentsSettings, setSavingAttachmentsSettings] = useState(false)
  const [attMaxSizeDraft, setAttMaxSizeDraft] = useState('25')
  const [newAttExtInput, setNewAttExtInput] = useState('')
  const [newAttExtLabel, setNewAttExtLabel] = useState('')
  const [newAttExtMime, setNewAttExtMime] = useState('text/plain')
  const [newAttExtBinary, setNewAttExtBinary] = useState<'text' | 'binary'>('text')
  const {
    search: attExtensionSearch,
    setSearch: setAttExtensionSearch,
    page: attExtPage,
    setPage: setAttExtPage,
    perPage: attExtPerPage,
    setPerPage: setAttExtPerPage,
  } = usePersistedListFilters('settings_attachment_extensions')

  // Estado API Keys
  const [keys, setKeys] = useState<ApiKeyItem[]>([])
  const [keysTotal, setKeysTotal] = useState(0)
  const [keysTotalPages, setKeysTotalPages] = useState(1)
  const [keysViewMode, setKeysViewMode] = useViewMode('settings_apikeys', 'table')
  const [loadingKeys, setLoadingKeys] = useState(true)
  const [keyDialogOpen, setKeyDialogOpen] = useState(false)
  const [newKeyName, setNewKeyName] = useState('')
  const [creatingKey, setCreatingKey] = useState(false)
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null)
  const [copied, setCopied] = useState(false)
  const keysPag = usePersistedTablePagination('settings_apikeys')

  // Estado Usuários (ADMIN)
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [usersTotal, setUsersTotal] = useState(0)
  const [usersTotalPages, setUsersTotalPages] = useState(1)
  const [usersViewMode, setUsersViewMode] = useViewMode('settings_users', 'table')
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [userDialogOpen, setUserDialogOpen] = useState(false)
  const [newUserName, setNewUserName] = useState('')
  const [newUserEmail, setNewUserEmail] = useState('')
  const [newUserPassword, setNewUserPassword] = useState('')
  const [newUserRole, setNewUserRole] = useState<UserRole>('OPERATOR')
  const [creatingUser, setCreatingUser] = useState(false)
  const usersPag = usePersistedTablePagination('settings_users')

  const keyIds = useMemo(() => keys.map((k) => k.id), [keys])
  const keysSelection = useRowSelection(keyIds, 'settings_apikeys')

  const userIds = useMemo(
    () => users.filter((u) => u.id !== currentUserId).map((u) => u.id),
    [users, currentUserId],
  )
  const usersSelection = useRowSelection(userIds, 'settings_users')

  const neutralThemes = useMemo(
    () => COLOR_THEMES.filter((t) => t.category === 'neutral'),
    [],
  )
  const accentThemes = useMemo(
    () => COLOR_THEMES.filter((t) => t.category === 'accent'),
    [],
  )
  const activeColorThemeMeta = useMemo(
    () => COLOR_THEMES.find((t) => t.id === colorTheme) ?? COLOR_THEMES[0],
    [colorTheme],
  )

  const filteredArtifactExtensions = useMemo(() => {
    if (!artifactsSettings) return []
    return artifactsSettings.extensions.filter((rule) =>
      matchesSearchQuery(
        extensionSearch,
        rule.ext,
        rule.ext.replace(/^\./, ''),
        rule.label,
        rule.mimeType,
        rule.isBinary ? 'Binário' : 'Texto UTF-8',
        rule.enabled ? 'Permitida Ativa' : 'Bloqueada Inativa',
      ),
    )
  }, [artifactsSettings, extensionSearch])

  const filteredAttachmentExtensions = useMemo(() => {
    if (!attachmentsSettings) return []
    return attachmentsSettings.extensions.filter((rule) =>
      matchesSearchQuery(
        attExtensionSearch,
        rule.ext,
        rule.ext.replace(/^\./, ''),
        rule.label,
        rule.mimeType,
        rule.isBinary ? 'Binário' : 'Texto UTF-8',
        rule.enabled ? 'Permitida Ativa' : 'Bloqueada Inativa',
      ),
    )
  }, [attachmentsSettings, attExtensionSearch])

  const pagedArtifactExtensions = useMemo(
    () => paginateClientList(filteredArtifactExtensions, artExtPage, artExtPerPage),
    [filteredArtifactExtensions, artExtPage, artExtPerPage],
  )

  const pagedAttachmentExtensions = useMemo(
    () => paginateClientList(filteredAttachmentExtensions, attExtPage, attExtPerPage),
    [filteredAttachmentExtensions, attExtPage, attExtPerPage],
  )

  const visibleArtifactExts = useMemo(
    () => pagedArtifactExtensions.items.map((r) => r.ext),
    [pagedArtifactExtensions.items],
  )
  const artifactExtSelection = useRowSelection(
    visibleArtifactExts,
    'settings_artifact_extensions',
  )

  const visibleAttachmentExts = useMemo(
    () => pagedAttachmentExtensions.items.map((r) => r.ext),
    [pagedAttachmentExtensions.items],
  )
  const attachmentExtSelection = useRowSelection(
    visibleAttachmentExts,
    'settings_attachment_extensions',
  )

  const handleSelectColorTheme = async (nextTheme: ColorThemeId) => {
    if (nextTheme === colorTheme) return
    setSavingBrandingSlot('colorTheme')
    try {
      await updateBranding({ colorTheme: nextTheme })
      const meta = COLOR_THEMES.find((t) => t.id === nextTheme)
      toastSuccess(
        nextTheme === DEFAULT_COLOR_THEME
          ? 'Tema de cores restaurado para o padrão do sistema.'
          : `Tema de cores alterado para "${meta?.label || nextTheme}".`,
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar tema de cores.')
    } finally {
      setSavingBrandingSlot(null)
    }
  }

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (file.size > 2 * 1024 * 1024) {
        reject(new Error('A imagem excede o limite máximo de 2 MB.'))
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result)
        } else {
          reject(new Error('Não foi possível ler o arquivo selecionado.'))
        }
      }
      reader.onerror = () => reject(new Error('Erro ao processar arquivo de imagem.'))
      reader.readAsDataURL(file)
    })

  const handleToggleShowLoginLogo = async (checked: boolean) => {
    setSavingBrandingSlot('showLogin')
    try {
      await updateBranding({ showLoginLogo: checked })
      toastSuccess(
        checked
          ? 'Exibição do logo ativada na tela de login.'
          : 'Logo ocultado na tela de login.',
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar configuração.')
    } finally {
      setSavingBrandingSlot(null)
    }
  }

  const handleUploadBrandingImage = async (
    e: ChangeEvent<HTMLInputElement>,
    slot: 'loginLogo' | 'menuExpanded' | 'menuCollapsed',
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setSavingBrandingSlot(slot)
    try {
      const dataUrl = await readFileAsDataUrl(file)
      if (slot === 'loginLogo') {
        await updateBranding({ loginLogoDataUrl: dataUrl })
        toastSuccess('Logo da tela de login atualizado com sucesso.')
      } else if (slot === 'menuExpanded') {
        await updateBranding({ menuExpandedLogoDataUrl: dataUrl })
        toastSuccess('Logo do menu (versão expandida) atualizado com sucesso.')
      } else {
        await updateBranding({ menuCollapsedLogoDataUrl: dataUrl })
        toastSuccess('Logo do menu (versão comprimida) atualizado com sucesso.')
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao enviar imagem.')
    } finally {
      setSavingBrandingSlot(null)
    }
  }

  const handleResetBrandingImage = async (
    slot: 'loginLogo' | 'menuExpanded' | 'menuCollapsed',
  ) => {
    setSavingBrandingSlot(slot)
    try {
      if (slot === 'loginLogo') {
        await updateBranding({ loginLogoDataUrl: null })
        toastSuccess('Logo da tela de login restaurado para o padrão do sistema.')
      } else if (slot === 'menuExpanded') {
        await updateBranding({ menuExpandedLogoDataUrl: null })
        toastSuccess('Logo do menu (versão expandida) restaurado para o padrão do sistema.')
      } else {
        await updateBranding({ menuCollapsedLogoDataUrl: null })
        toastSuccess('Logo do menu (versão comprimida) restaurado para o padrão do sistema.')
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao restaurar imagem padrão.')
    } finally {
      setSavingBrandingSlot(null)
    }
  }

  const loadKeys = async () => {
    setLoadingKeys(true)
    try {
      const data = await api.listApiKeys({
        page: keysPag.page,
        perPage: keysPag.perPage,
      })
      setKeys(data.items)
      setKeysTotal(data.total)
      setKeysTotalPages(data.totalPages)
      if (data.page !== keysPag.page) {
        keysPag.setPage(data.page)
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao carregar API Keys.')
    } finally {
      setLoadingKeys(false)
    }
  }

  const loadUsers = async () => {
    if (!isAdmin) return
    setLoadingUsers(true)
    try {
      const data = await api.listUsers({
        page: usersPag.page,
        perPage: usersPag.perPage,
      })
      setUsers(data.items)
      setUsersTotal(data.total)
      setUsersTotalPages(data.totalPages)
      if (data.page !== usersPag.page) {
        usersPag.setPage(data.page)
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao carregar usuários.')
    } finally {
      setLoadingUsers(false)
    }
  }

  const loadPromptTemplate = async () => {
    setLoadingPrompt(true)
    try {
      const cfg = await api.getPromptTemplate()
      setPromptConfig(cfg)
      setPromptDraft(cfg.template)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao carregar modelo de prompt.')
    } finally {
      setLoadingPrompt(false)
    }
  }

  const loadArtifactsSettings = async () => {
    setLoadingArtifactsSettings(true)
    try {
      const cfg = await api.getArtifactsSettings()
      setArtifactsSettings(cfg)
      setMaxSizeDraft(String(cfg.maxFileSizeMb))
    } catch (err) {
      toastError(
        err instanceof Error
          ? err.message
          : 'Erro ao carregar configurações de artefatos.',
      )
    } finally {
      setLoadingArtifactsSettings(false)
    }
  }

  const loadAttachmentsSettings = async () => {
    setLoadingAttachmentsSettings(true)
    try {
      const cfg = await api.getAttachmentsSettings()
      setAttachmentsSettings(cfg)
      setAttMaxSizeDraft(String(cfg.maxFileSizeMb))
    } catch (err) {
      toastError(
        err instanceof Error
          ? err.message
          : 'Erro ao carregar configurações de anexos.',
      )
    } finally {
      setLoadingAttachmentsSettings(false)
    }
  }

  useEffect(() => {
    loadPromptTemplate()
    loadArtifactsSettings()
    loadAttachmentsSettings()
  }, [])

  useEffect(() => {
    void loadKeys()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysPag.page, keysPag.perPage])

  useEffect(() => {
    if (isAdmin) {
      void loadUsers()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, usersPag.page, usersPag.perPage])

  const handleNewExtChange = (raw: string) => {
    setNewExtInput(raw)
    const clean = raw.trim().toLowerCase()
    if (!clean) return
    const normalized = clean.startsWith('.') ? clean : `.${clean}`
    const hint = CLIENT_EXTENSION_HINTS[normalized]
    if (hint) {
      setNewExtLabel(hint.label)
      setNewExtMime(hint.mimeType)
      setNewExtBinary(hint.isBinary ? 'binary' : 'text')
    } else if (!newExtLabel) {
      setNewExtMime('text/plain')
    }
  }

  const serializeExtensionsPayload = (list: ArtifactExtensionRule[]) =>
    list.map(({ ext, label, mimeType, isBinary, enabled }) => ({
      ext,
      label,
      mimeType,
      isBinary,
      enabled,
    }))

  const handleToggleExtension = async (targetExt: string, nextEnabled: boolean) => {
    if (!artifactsSettings || !isAdmin) return
    setSavingArtifactsSettings(true)
    const nextList = artifactsSettings.extensions.map((item) =>
      item.ext === targetExt ? { ...item, enabled: nextEnabled } : item,
    )
    try {
      const updated = await api.updateArtifactsSettings({
        extensions: serializeExtensionsPayload(nextList),
      })
      setArtifactsSettings(updated)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar extensão.')
    } finally {
      setSavingArtifactsSettings(false)
    }
  }

  const handleAddExtension = async (e: FormEvent) => {
    e.preventDefault()
    if (!artifactsSettings || !isAdmin) return
    const raw = newExtInput.trim().toLowerCase()
    if (!raw) return
    const normalized = raw.startsWith('.') ? raw : `.${raw}`
    if (artifactsSettings.extensions.some((item) => item.ext === normalized)) {
      toastError(`A extensão "${normalized}" já está cadastrada na lista abaixo.`)
      return
    }

    setSavingArtifactsSettings(true)
    const fallbackUpper = normalized.replace(/^\./, '').toUpperCase()
    const newRule: ArtifactExtensionRule = {
      ext: normalized,
      label: newExtLabel.trim() || `Arquivo ${fallbackUpper}`,
      mimeType:
        newExtMime.trim() ||
        (newExtBinary === 'binary' ? 'application/octet-stream' : 'text/plain'),
      isBinary: newExtBinary === 'binary',
      enabled: true,
    }

    try {
      const updated = await api.updateArtifactsSettings({
        extensions: serializeExtensionsPayload([...artifactsSettings.extensions, newRule]),
      })
      setArtifactsSettings(updated)
      setNewExtInput('')
      setNewExtLabel('')
      setNewExtMime('text/plain')
      setNewExtBinary('text')
      toastSuccess(`Extensão "${normalized}" adicionada e habilitada.`)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao adicionar extensão.')
    } finally {
      setSavingArtifactsSettings(false)
    }
  }

  const handleRemoveExtension = async (targetExt: string) => {
    if (!artifactsSettings || !isAdmin) return
    setSavingArtifactsSettings(true)
    try {
      const updated = await api.updateArtifactsSettings({
        extensions: serializeExtensionsPayload(
          artifactsSettings.extensions.filter((item) => item.ext !== targetExt),
        ),
      })
      setArtifactsSettings(updated)
      artifactExtSelection.removeSelected(targetExt)
      toastSuccess(`Extensão "${targetExt}" removida da lista.`)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover extensão.')
    } finally {
      setSavingArtifactsSettings(false)
    }
  }

  const handleBulkRemoveArtifactExtensions = async () => {
    if (!artifactsSettings || !isAdmin || artifactExtSelection.selectedIds.length === 0) return
    const targetExts = [...artifactExtSelection.selectedIds]
    const targetSet = new Set(targetExts)
    setSavingArtifactsSettings(true)
    try {
      const updated = await api.updateArtifactsSettings({
        extensions: serializeExtensionsPayload(
          artifactsSettings.extensions.filter((item) => !targetSet.has(item.ext)),
        ),
      })
      setArtifactsSettings(updated)
      artifactExtSelection.removeManySelected(targetExts)
      toastSuccess(
        targetExts.length === 1
          ? `Extensão "${targetExts[0]}" removida da lista.`
          : `${targetExts.length} extensões removidas da lista.`,
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover extensões selecionadas.')
    } finally {
      setSavingArtifactsSettings(false)
    }
  }

  const handleSaveMaxArtifactSize = async (e: FormEvent) => {
    e.preventDefault()
    if (!isAdmin) return
    const parsed = parseInt(maxSizeDraft, 10)
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 200) {
      toastError('Informe um limite entre 1 MB e 200 MB.')
      return
    }
    setSavingArtifactsSettings(true)
    try {
      const updated = await api.updateArtifactsSettings({ maxFileSizeMb: parsed })
      setArtifactsSettings(updated)
      setMaxSizeDraft(String(updated.maxFileSizeMb))
      toastSuccess(`Limite máximo atualizado para ${updated.maxFileSizeMb} MB por arquivo.`)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao salvar limite de tamanho.')
    } finally {
      setSavingArtifactsSettings(false)
    }
  }

  const handleResetArtifactsSettings = async () => {
    if (!isAdmin) return
    setSavingArtifactsSettings(true)
    try {
      const updated = await api.updateArtifactsSettings({ resetToDefault: true })
      setArtifactsSettings(updated)
      setMaxSizeDraft(String(updated.maxFileSizeMb))
      artifactExtSelection.clearSelection()
      toastSuccess('Configurações de artefatos restauradas para o padrão do sistema.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao restaurar padrões.')
    } finally {
      setSavingArtifactsSettings(false)
    }
  }

  const handleNewAttExtChange = (raw: string) => {
    setNewAttExtInput(raw)
    const clean = raw.trim().toLowerCase()
    if (!clean) return
    const normalized = clean.startsWith('.') ? clean : `.${clean}`
    const hint = CLIENT_EXTENSION_HINTS[normalized]
    if (hint) {
      setNewAttExtLabel(hint.label)
      setNewAttExtMime(hint.mimeType)
      setNewAttExtBinary(hint.isBinary ? 'binary' : 'text')
    } else if (!newAttExtLabel) {
      setNewAttExtMime('text/plain')
    }
  }

  const handleTogglePersistExecutionAttachments = async (nextPersist: boolean) => {
    if (!attachmentsSettings || !isAdmin) return
    setSavingAttachmentsSettings(true)
    try {
      const updated = await api.updateAttachmentsSettings({
        persistExecutionAttachments: nextPersist,
      })
      setAttachmentsSettings(updated)
      toastSuccess(
        nextPersist
          ? 'Persistência de anexos de Execuções e Playground ativada.'
          : 'Modo efêmero ativado: anexos avulsos serão removidos do disco após o término de cada execução.',
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar política de retenção.')
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleToggleAttachmentExtension = async (targetExt: string, nextEnabled: boolean) => {
    if (!attachmentsSettings || !isAdmin) return
    setSavingAttachmentsSettings(true)
    const nextList = attachmentsSettings.extensions.map((item) =>
      item.ext === targetExt ? { ...item, enabled: nextEnabled } : item,
    )
    try {
      const updated = await api.updateAttachmentsSettings({
        extensions: serializeExtensionsPayload(nextList),
      })
      setAttachmentsSettings(updated)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar extensão de anexo.')
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleAddAttachmentExtension = async (e: FormEvent) => {
    e.preventDefault()
    if (!attachmentsSettings || !isAdmin) return
    const raw = newAttExtInput.trim().toLowerCase()
    if (!raw) return
    const normalized = raw.startsWith('.') ? raw : `.${raw}`
    if (attachmentsSettings.extensions.some((item) => item.ext === normalized)) {
      toastError(`A extensão "${normalized}" já está cadastrada na lista de anexos.`)
      return
    }

    setSavingAttachmentsSettings(true)
    const fallbackUpper = normalized.replace(/^\./, '').toUpperCase()
    const newRule: ArtifactExtensionRule = {
      ext: normalized,
      label: newAttExtLabel.trim() || `Arquivo ${fallbackUpper}`,
      mimeType:
        newAttExtMime.trim() ||
        (newAttExtBinary === 'binary' ? 'application/octet-stream' : 'text/plain'),
      isBinary: newAttExtBinary === 'binary',
      enabled: true,
    }

    try {
      const updated = await api.updateAttachmentsSettings({
        extensions: serializeExtensionsPayload([...attachmentsSettings.extensions, newRule]),
      })
      setAttachmentsSettings(updated)
      setNewAttExtInput('')
      setNewAttExtLabel('')
      setNewAttExtMime('text/plain')
      setNewAttExtBinary('text')
      toastSuccess(`Extensão de anexo "${normalized}" adicionada e habilitada.`)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao adicionar extensão de anexo.')
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleRemoveAttachmentExtension = async (targetExt: string) => {
    if (!attachmentsSettings || !isAdmin) return
    setSavingAttachmentsSettings(true)
    try {
      const updated = await api.updateAttachmentsSettings({
        extensions: serializeExtensionsPayload(
          attachmentsSettings.extensions.filter((item) => item.ext !== targetExt),
        ),
      })
      setAttachmentsSettings(updated)
      attachmentExtSelection.removeSelected(targetExt)
      toastSuccess(`Extensão "${targetExt}" removida da lista de anexos.`)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover extensão de anexo.')
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleBulkRemoveAttachmentExtensions = async () => {
    if (!attachmentsSettings || !isAdmin || attachmentExtSelection.selectedIds.length === 0) return
    const targetExts = [...attachmentExtSelection.selectedIds]
    const targetSet = new Set(targetExts)
    setSavingAttachmentsSettings(true)
    try {
      const updated = await api.updateAttachmentsSettings({
        extensions: serializeExtensionsPayload(
          attachmentsSettings.extensions.filter((item) => !targetSet.has(item.ext)),
        ),
      })
      setAttachmentsSettings(updated)
      attachmentExtSelection.removeManySelected(targetExts)
      toastSuccess(
        targetExts.length === 1
          ? `Extensão "${targetExts[0]}" removida da lista de anexos.`
          : `${targetExts.length} extensões removidas da lista de anexos.`,
      )
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : 'Erro ao remover extensões de anexo selecionadas.',
      )
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleSaveMaxAttachmentSize = async (e: FormEvent) => {
    e.preventDefault()
    if (!isAdmin) return
    const parsed = parseInt(attMaxSizeDraft, 10)
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 200) {
      toastError('Informe um limite entre 1 MB e 200 MB.')
      return
    }
    setSavingAttachmentsSettings(true)
    try {
      const updated = await api.updateAttachmentsSettings({ maxFileSizeMb: parsed })
      setAttachmentsSettings(updated)
      setAttMaxSizeDraft(String(updated.maxFileSizeMb))
      toastSuccess(`Limite máximo de anexo atualizado para ${updated.maxFileSizeMb} MB.`)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao salvar limite de tamanho.')
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleResetAttachmentsSettings = async () => {
    if (!isAdmin) return
    setSavingAttachmentsSettings(true)
    try {
      const updated = await api.updateAttachmentsSettings({ resetToDefault: true })
      setAttachmentsSettings(updated)
      setAttMaxSizeDraft(String(updated.maxFileSizeMb))
      attachmentExtSelection.clearSelection()
      toastSuccess('Configurações de anexos restauradas para o padrão do sistema.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao restaurar padrões de anexos.')
    } finally {
      setSavingAttachmentsSettings(false)
    }
  }

  const handleSavePromptTemplate = async (e: FormEvent) => {
    e.preventDefault()
    setSavingPrompt(true)
    try {
      const updated = await api.updatePromptTemplate(promptDraft)
      setPromptConfig(updated)
      setPromptDraft(updated.template)
      toastSuccess('Modelo global de prompt salvo com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao salvar modelo de prompt.')
    } finally {
      setSavingPrompt(false)
    }
  }

  const handleResetPromptTemplate = async () => {
    setSavingPrompt(true)
    try {
      const updated = await api.updatePromptTemplate(null)
      setPromptConfig(updated)
      setPromptDraft(updated.template)
      toastSuccess('Modelo global restaurado para o padrão.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao restaurar modelo.')
    } finally {
      setSavingPrompt(false)
    }
  }

  const insertPromptVariable = (token: string) => {
    const el = promptRef.current
    if (!el) {
      setPromptDraft((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${token}`)
      return
    }
    const start = el.selectionStart ?? promptDraft.length
    const end = el.selectionEnd ?? promptDraft.length
    const next = `${promptDraft.slice(0, start)}${token}${promptDraft.slice(end)}`
    setPromptDraft(next)
    requestAnimationFrame(() => {
      el.focus()
      const caret = start + token.length
      el.setSelectionRange(caret, caret)
    })
  }

  const handleCreateKey = async (e: FormEvent) => {
    e.preventDefault()
    if (!newKeyName.trim()) return
    setCreatingKey(true)
    try {
      const created = await api.createApiKey(newKeyName.trim())
      setCreatedKey(created)
      setNewKeyName('')
      setKeyDialogOpen(false)
      await loadKeys()
      toastSuccess('API Key criada com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao criar API Key.')
    } finally {
      setCreatingKey(false)
    }
  }

  const handleRevokeKey = async (id: string) => {
    try {
      await api.revokeApiKey(id)
      keysSelection.removeSelected(id)
      await loadKeys()
      toastSuccess('API Key revogada com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao revogar API Key.')
    }
  }

  const handleBulkRevokeKeys = async () => {
    if (keysSelection.selectedIds.length === 0) return
    const targetIds = [...keysSelection.selectedIds]
    const results = await Promise.allSettled(
      targetIds.map((id) => api.revokeApiKey(id)),
    )
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targetIds.length - succeededIds.length

    if (succeededIds.length > 0) {
      keysSelection.removeManySelected(succeededIds)
      await loadKeys()
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? '1 API Key revogada com sucesso.'
          : `${succeededIds.length} API Keys revogadas com sucesso.`,
      )
    } else {
      toastError(
        `Não foi possível revogar ${failedCount} de ${targetIds.length} API Key(s).`,
      )
    }
  }

  const copySecret = async (secret: string) => {
    await navigator.clipboard.writeText(secret)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault()
    setCreatingUser(true)
    try {
      await api.createUser({
        name: newUserName.trim(),
        email: newUserEmail.trim(),
        password: newUserPassword,
        role: newUserRole,
      })
      setNewUserName('')
      setNewUserEmail('')
      setNewUserPassword('')
      setNewUserRole('OPERATOR')
      setUserDialogOpen(false)
      await loadUsers()
      toastSuccess('Usuário cadastrado com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário.')
    } finally {
      setCreatingUser(false)
    }
  }

  const handleToggleUserActive = async (target: ManagedUser, nextActive: boolean) => {
    try {
      await api.updateUser(target.id, { isActive: nextActive })
      await loadUsers()
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar status do usuário.')
    }
  }

  const handleChangeUserRole = async (target: ManagedUser, nextRole: UserRole) => {
    try {
      await api.updateUser(target.id, { role: nextRole })
      await loadUsers()
      toastSuccess('Perfil do usuário atualizado.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao alterar perfil do usuário.')
    }
  }

  const handleDeleteUser = async (id: string) => {
    try {
      await api.deleteUser(id)
      usersSelection.removeSelected(id)
      await loadUsers()
      toastSuccess('Usuário removido com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover usuário.')
    }
  }

  const handleBulkDeleteUsers = async () => {
    const targetIds = usersSelection.selectedIds.filter(
      (id) => id !== currentUserId,
    )
    if (targetIds.length === 0) {
      usersSelection.clearSelection()
      return
    }
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteUser(id)),
    )
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targetIds.length - succeededIds.length

    if (succeededIds.length > 0) {
      usersSelection.removeManySelected(succeededIds)
      await loadUsers()
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? '1 usuário removido com sucesso.'
          : `${succeededIds.length} usuários removidos com sucesso.`,
      )
    } else {
      toastError(
        `Não foi possível remover ${failedCount} de ${targetIds.length} usuário(s).`,
      )
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Configurações</h1>
        <p className="text-sm text-muted-foreground">
          Gerencie preferências globais, parâmetros operacionais, personalização e controle de acesso da plataforma.
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setActiveTab(val)
          setSearchParams(val === 'api-keys' ? {} : { tab: val }, { replace: true })
        }}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="api-keys" className="gap-2">
            <KeyRound className="size-4 text-amber-600 dark:text-amber-400" />
            API Keys
          </TabsTrigger>
          <TabsTrigger value="prompt" className="gap-2">
            <Sparkles className="size-4 text-violet-600 dark:text-violet-400" />
            Prompt Global
          </TabsTrigger>
          <TabsTrigger value="artifacts" className="gap-2">
            <FileText className="size-4 text-indigo-600 dark:text-indigo-400" />
            Artefatos
          </TabsTrigger>
          <TabsTrigger value="attachments" className="gap-2">
            <Paperclip className="size-4 text-cyan-600 dark:text-cyan-400" />
            Anexos
          </TabsTrigger>
          <TabsTrigger value="branding" className="gap-2">
            <Palette className="size-4 text-pink-600 dark:text-pink-400" />
            Identidade Visual
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="users" className="gap-2">
              <Users className="size-4 text-emerald-600 dark:text-emerald-400" />
              Usuários
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="api-keys" className="space-y-4">
          <Dialog
            open={Boolean(createdKey)}
            onOpenChange={(open) => {
              if (!open) {
                setCreatedKey(null)
                setCopied(false)
              }
            }}
          >
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-emerald-600 dark:text-emerald-400" />
                  <DialogTitle>API Key criada — copie agora</DialogTitle>
                </div>
                <DialogDescription>
                  Por segurança, o valor completo desta chave não será exibido novamente.
                </DialogDescription>
              </DialogHeader>
              {createdKey && (
                <div className="space-y-3 py-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="created-api-key">Chave gerada ({createdKey.name})</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="created-api-key"
                        readOnly
                        value={createdKey.plainTextKey}
                        className="font-mono text-xs"
                        onFocus={(e) => e.currentTarget.select()}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => copySecret(createdKey.plainTextKey)}
                      >
                        {copied ? (
                          <Check className="mr-1 size-4 text-emerald-600" />
                        ) : (
                          <Copy className="mr-1 size-4" />
                        )}
                        {copied ? 'Copiado' : 'Copiar'}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => {
                    setCreatedKey(null)
                    setCopied(false)
                  }}
                >
                  Concluir
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle className="text-base">Chaves de API</CardTitle>
                <CardDescription>
                  Permitem que agentes de IA interajam com a API REST (header{' '}
                  <code className="text-xs">X-Api-Key</code> ou{' '}
                  <code className="text-xs">Authorization: Bearer</code>).
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SelectionCountBadge
                  selectedCount={keysSelection.selectedCount}
                  onClearSelection={keysSelection.clearSelection}
                />
                <BulkDeleteActionsMenu
                  selectedCount={keysSelection.selectedCount}
                  singularLabel="API Key"
                  pluralLabel="API Keys"
                  gender="f"
                  actionVerb="Revogar"
                  busyVerb="Revogando..."
                  size="sm"
                  confirmDescription={
                    keysSelection.selectedCount === 1
                      ? 'Qualquer agente ou script usando a chave selecionada perderá acesso imediatamente.'
                      : `Qualquer agente ou script usando as ${keysSelection.selectedCount} chaves selecionadas perderá acesso imediatamente.`
                  }
                  onConfirmDelete={handleBulkRevokeKeys}
                />
                <ViewModeToggle value={keysViewMode} onChange={setKeysViewMode} />
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<a href="/api/docs" target="_blank" rel="noreferrer" />}
                >
                  <ExternalLink className="mr-2 size-4 text-sky-600 dark:text-sky-400" />
                  Swagger API
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<a href="/api/docs-json" target="_blank" rel="noreferrer" />}
                >
                  <ExternalLink className="mr-2 size-4 text-sky-600 dark:text-sky-400" />
                  OpenAPI JSON
                </Button>

                <Dialog open={keyDialogOpen} onOpenChange={setKeyDialogOpen}>
                  <DialogTrigger
                    render={
                      <Button size="sm">
                        <Plus className="mr-2 size-4" />
                        Nova API Key
                      </Button>
                    }
                  />
                  <DialogContent>
                    <form onSubmit={handleCreateKey}>
                      <DialogHeader>
                        <DialogTitle>Gerar nova API Key</DialogTitle>
                        <DialogDescription>
                          Defina um nome identificável para o agente ou automação que utilizará esta
                          chave.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="my-4 space-y-2">
                        <Label htmlFor="key-name">Nome da chave</Label>
                        <Input
                          id="key-name"
                          placeholder="Ex: Agente agy — Estação Principal"
                          value={newKeyName}
                          onChange={(e) => setNewKeyName(e.target.value)}
                          required
                        />
                      </div>
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setKeyDialogOpen(false)}
                        >
                          Cancelar
                        </Button>
                        <Button type="submit" disabled={creatingKey}>
                          {creatingKey ? 'Gerando...' : 'Gerar chave'}
                        </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            </CardHeader>

            <CardContent>
              {keysViewMode === 'table' ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={keysSelection.allVisibleSelected}
                          indeterminate={keysSelection.someVisibleSelected}
                          onCheckedChange={() => keysSelection.toggleAllVisible()}
                          disabled={loadingKeys || keys.length === 0}
                          aria-label="Selecionar todas as API Keys listadas"
                        />
                      </TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Prefixo</TableHead>
                      <TableHead>Escopos</TableHead>
                      <TableHead>Último uso</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingKeys ? (
                      <TableRow>
                        <TableCell colSpan={6}>
                          <LoadingState compact />
                        </TableCell>
                      </TableRow>
                    ) : keys.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                          Nenhuma API Key cadastrada ainda.
                        </TableCell>
                      </TableRow>
                    ) : (
                      keys.map((key) => (
                        <TableRow
                          key={key.id}
                          data-state={keysSelection.isSelected(key.id) ? 'selected' : undefined}
                        >
                          <TableCell className="w-10">
                            <Checkbox
                              checked={keysSelection.isSelected(key.id)}
                              onCheckedChange={(checked) =>
                                keysSelection.toggleOne(key.id, Boolean(checked))
                              }
                              aria-label={`Selecionar API Key ${key.name}`}
                            />
                          </TableCell>
                          <TableCell className="font-medium">{key.name}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {key.keyPrefix}...
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {key.scopes.map((scope) => (
                                <Badge key={scope} variant="secondary">
                                  {scope}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {key.lastUsedAt
                              ? new Date(key.lastUsedAt).toLocaleString('pt-BR')
                              : 'Nunca usada'}
                          </TableCell>
                          <TableCell className="text-right">
                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button variant="ghost" size="icon" aria-label="Revogar">
                                    <Trash2 className="size-4 text-destructive" />
                                  </Button>
                                }
                              />
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Revogar API Key?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Qualquer agente ou script usando <strong>{key.name}</strong>{' '}
                                    perderá acesso imediatamente.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleRevokeKey(key.id)}>
                                    Revogar
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : keys.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  Nenhuma API Key cadastrada ainda.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {keys.map((key) => (
                    <Card
                      key={key.id}
                      className={`flex flex-col justify-between ${
                        keysSelection.isSelected(key.id) ? 'ring-2 ring-primary/40' : ''
                      }`}
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={keysSelection.isSelected(key.id)}
                            onCheckedChange={(checked) =>
                              keysSelection.toggleOne(key.id, Boolean(checked))
                            }
                            aria-label={`Selecionar API Key ${key.name}`}
                          />
                          <CardTitle className="text-sm">{key.name}</CardTitle>
                        </div>
                        <CardDescription className="font-mono text-xs">
                          {key.keyPrefix}...
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex flex-wrap gap-1">
                          {key.scopes.map((scope) => (
                            <Badge key={scope} variant="secondary">
                              {scope}
                            </Badge>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Último uso:{' '}
                          {key.lastUsedAt
                            ? new Date(key.lastUsedAt).toLocaleString('pt-BR')
                            : 'Nunca usada'}
                        </p>
                      </CardContent>
                      <CardFooter className="justify-end border-t pt-3">
                        <AlertDialog>
                          <AlertDialogTrigger
                            render={
                              <Button variant="ghost" size="sm" className="text-destructive">
                                <Trash2 className="mr-1.5 size-3.5" />
                                Revogar
                              </Button>
                            }
                          />
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Revogar API Key?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Qualquer agente ou script usando <strong>{key.name}</strong> perderá
                                acesso imediatamente.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleRevokeKey(key.id)}>
                                Revogar
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              )}

              {(keysViewMode === 'table' || keys.length > 0) && (
                <TablePaginationBar
                  total={keysTotal}
                  page={keysPag.page}
                  perPage={keysPag.perPage}
                  totalPages={keysTotalPages}
                  onPageChange={keysPag.setPage}
                  onPerPageChange={keysPag.setPerPage}
                  disabled={loadingKeys}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prompt" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Modelo Global de Injeção de Prompt</CardTitle>
                  <CardDescription>
                    Define como o TriggerOps combina o contexto automático das credenciais com o prompt de cada Automação antes de enviar ao agente de IA.
                  </CardDescription>
                </div>
                {promptConfig && (
                  <Badge variant={promptConfig.isCustom ? 'secondary' : 'outline'}>
                    {promptConfig.isCustom ? 'Personalizado' : 'Padrão do sistema'}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {loadingPrompt ? (
                <LoadingState compact />
              ) : (
                <form onSubmit={handleSavePromptTemplate} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="global-prompt-template">Template do envelope</Label>
                    <Textarea
                      ref={promptRef}
                      id="global-prompt-template"
                      value={promptDraft}
                      onChange={(e) => setPromptDraft(e.target.value)}
                      disabled={!isAdmin}
                      className="min-h-[220px] font-mono text-xs leading-relaxed"
                      rows={10}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">
                      Variáveis disponíveis (clique para inserir)
                    </Label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(promptConfig?.availableVariables || []).map((v) => (
                        <button
                          key={v.token}
                          type="button"
                          disabled={!isAdmin}
                          onClick={() => insertPromptVariable(v.token)}
                          className="flex flex-col items-start gap-0.5 rounded-md border bg-muted/25 px-3 py-2 text-left transition-colors hover:border-primary/50 hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <code className="font-mono text-xs font-medium text-foreground">
                            {v.token}
                          </code>
                          <span className="text-[11px] text-muted-foreground">
                            {v.description}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {isAdmin ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                      <AlertDialog>
                        <AlertDialogTrigger
                          render={
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={savingPrompt || !promptConfig?.isCustom}
                            >
                              <RotateCcw className="mr-2 size-4" />
                              Restaurar padrão
                            </Button>
                          }
                        />
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Restaurar modelo global de prompt?</AlertDialogTitle>
                            <AlertDialogDescription>
                              O template personalizado atual será removido e substituído pelo
                              envelope padrão do sistema.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={handleResetPromptTemplate}>
                              Restaurar padrão
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                      <Button type="submit" size="sm" disabled={savingPrompt}>
                        <Save className="mr-2 size-4" />
                        {savingPrompt ? 'Salvando...' : 'Salvar modelo'}
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Apenas administradores podem alterar o modelo global de prompt.
                    </p>
                  )}
                </form>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="branding" className="space-y-4">
          {loadingBranding ? (
            <LoadingState compact />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Identidade Visual (White Label)</CardTitle>
                <CardDescription>
                  Personalize o tema global de cores da interface e as imagens de logotipo exibidas na tela de login e na barra de menu.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs
                  value={brandingSubTab}
                  onValueChange={(val) => setBrandingSubTab(val as 'logos' | 'colors')}
                  className="space-y-5"
                >
                  <TabsList>
                    <TabsTrigger value="logos" className="gap-2">
                      <ImageIcon className="size-4 text-sky-600 dark:text-sky-400" />
                      Imagens de Logotipo
                    </TabsTrigger>
                    <TabsTrigger value="colors" className="gap-2">
                      <Palette className="size-4 text-pink-600 dark:text-pink-400" />
                      Tema de Cores
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="colors" className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/15 p-4">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-medium">Paleta Global da Plataforma</h3>
                        <p className="text-xs text-muted-foreground">
                          Presets oficiais do Shadcn UI em OKLCH aplicados em tempo real nos modos Claro e Escuro.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={colorTheme !== DEFAULT_COLOR_THEME ? 'secondary' : 'outline'}
                          className="gap-1.5"
                        >
                          <span
                            aria-hidden="true"
                            className="size-2.5 rounded-full border border-black/15 dark:border-white/20"
                            style={{ backgroundColor: activeColorThemeMeta.swatchLight }}
                          />
                          {activeColorThemeMeta.label}
                        </Badge>
                        {isAdmin && colorTheme !== DEFAULT_COLOR_THEME && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingBrandingSlot !== null}
                            onClick={() => handleSelectColorTheme(DEFAULT_COLOR_THEME)}
                          >
                            <RotateCcw className="mr-1.5 size-3.5" />
                            Restaurar padrão
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <Label className="text-xs font-medium text-muted-foreground">
                        Cores de Destaque
                      </Label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                        {accentThemes.map((theme) => {
                          const isSelected = colorTheme === theme.id
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              disabled={!isAdmin || savingBrandingSlot !== null}
                              onClick={() => handleSelectColorTheme(theme.id)}
                              aria-pressed={isSelected}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 ${
                                isSelected
                                  ? 'border-primary bg-primary/8 text-foreground ring-1 ring-primary'
                                  : 'bg-background hover:bg-muted/60'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="size-4 shrink-0 rounded-full border border-black/15 shadow-2xs dark:border-white/20"
                                  style={{ backgroundColor: theme.swatchLight }}
                                />
                                <span className="truncate">{theme.label}</span>
                              </span>
                              {isSelected && (
                                <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <Label className="text-xs font-medium text-muted-foreground">
                        Tons Neutros
                      </Label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                        {neutralThemes.map((theme) => {
                          const isSelected = colorTheme === theme.id
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              disabled={!isAdmin || savingBrandingSlot !== null}
                              onClick={() => handleSelectColorTheme(theme.id)}
                              aria-pressed={isSelected}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 ${
                                isSelected
                                  ? 'border-primary bg-primary/8 text-foreground ring-1 ring-primary'
                                  : 'bg-background hover:bg-muted/60'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="size-4 shrink-0 rounded-full border border-black/15 shadow-2xs dark:border-white/20"
                                  style={{ backgroundColor: theme.swatchLight }}
                                />
                                <span className="truncate">{theme.label}</span>
                              </span>
                              {isSelected && (
                                <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 px-4 py-3">
                      <span className="text-xs text-muted-foreground">
                        Pré-visualização dos componentes com o tema ativo:
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        <Button type="button" size="sm">
                          Ação principal
                        </Button>
                        <Button type="button" variant="outline" size="sm">
                          Secundário
                        </Button>
                        <Badge>Tag primária</Badge>
                        <div className="flex items-center gap-1.5">
                          <Switch checked aria-label="Exemplo de switch ativo" />
                          <Checkbox checked aria-label="Exemplo de checkbox marcado" />
                        </div>
                      </div>
                    </div>

                    {!isAdmin && (
                      <p className="text-xs text-muted-foreground">
                        Apenas administradores podem alterar o tema de cores da plataforma.
                      </p>
                    )}
                  </TabsContent>

                  <TabsContent value="logos" className="space-y-6">
                    <div className="space-y-4 rounded-lg border p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <h3 className="text-sm font-semibold">Logo da Tela de Login</h3>
                          <p className="text-xs text-muted-foreground">
                            Logo principal exibido na página inicial de autenticação. Recomenda-se uma imagem retangular horizontal contendo ícone e nome da empresa (PNG, SVG, WEBP ou JPG até 2 MB).
                          </p>
                        </div>
                        <Badge variant={branding.loginLogoDataUrl ? 'secondary' : 'outline'}>
                          {branding.loginLogoDataUrl ? 'Personalizado' : 'Padrão do sistema'}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/20 p-3.5">
                        <div className="space-y-0.5">
                          <Label
                            htmlFor="show-login-logo"
                            className="cursor-pointer text-sm font-medium"
                          >
                            Exibir logo na tela de login
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Quando desativado, o card de login é exibido sem nenhuma imagem de marca no cabeçalho.
                          </p>
                        </div>
                        <Switch
                          id="show-login-logo"
                          checked={branding.showLoginLogo}
                          disabled={!isAdmin || savingBrandingSlot !== null}
                          onCheckedChange={handleToggleShowLoginLogo}
                          aria-label="Exibir logo na tela de login"
                        />
                      </div>

                      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-muted/30 p-6">
                        <div
                          className={`transition-opacity ${
                            branding.showLoginLogo ? 'opacity-100' : 'opacity-40'
                          }`}
                        >
                          <img
                            src={
                              branding.loginLogoDataUrl ||
                              (document.documentElement.classList.contains('dark')
                                ? defaultLoginLogoDark
                                : defaultLoginLogoLight)
                            }
                            alt="Pré-visualização do logo da tela de login"
                            className="mx-auto block max-h-16 w-auto max-w-xs object-contain"
                          />
                        </div>
                        {!branding.showLoginLogo && (
                          <Badge variant="outline" className="text-[11px] text-muted-foreground">
                            Oculto atualmente na tela de login
                          </Badge>
                        )}
                      </div>

                      <input
                        ref={loginLogoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                        className="hidden"
                        onChange={(e) => handleUploadBrandingImage(e, 'loginLogo')}
                      />

                      {isAdmin ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingBrandingSlot !== null}
                            onClick={() => loginLogoInputRef.current?.click()}
                          >
                            {savingBrandingSlot === 'loginLogo' ? (
                              <Loader2 className="mr-2 size-4 animate-spin" />
                            ) : (
                              <Upload className="mr-2 size-4" />
                            )}
                            Enviar nova imagem
                          </Button>

                          {branding.loginLogoDataUrl && (
                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={savingBrandingSlot !== null}
                                  >
                                    <RotateCcw className="mr-2 size-4" />
                                    Remover e restaurar padrão
                                  </Button>
                                }
                              />
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Remover logotipo personalizado da tela de login?
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    A imagem enviada será removida e o logotipo original do sistema
                                    voltará a ser exibido na tela de login.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleResetBrandingImage('loginLogo')}
                                  >
                                    Remover imagem
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Apenas administradores podem personalizar a identidade visual.
                        </p>
                      )}
                    </div>

                    <div className="space-y-4 rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-semibold">Logo da Barra de Menu</h3>
                        <p className="text-xs text-muted-foreground">
                          Ícone quadrado exibido permanentemente no topo da barra lateral, ao lado de &quot;Trigger Ops&quot; e &quot;Orquestração &amp; Agentes&quot;. Você pode configurar imagens independentes para o menu expandido e para o menu comprimido.
                        </p>
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        {/* Versão Expandida */}
                        <div className="flex flex-col justify-between space-y-4 rounded-lg border bg-muted/10 p-4">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h4 className="text-sm font-medium">Versão Expandida</h4>
                                <p className="text-xs text-muted-foreground">
                                  Exibida quando o menu lateral está aberto.
                                </p>
                              </div>
                              <Badge
                                variant={
                                  branding.menuExpandedLogoDataUrl ? 'secondary' : 'outline'
                                }
                              >
                                {branding.menuExpandedLogoDataUrl ? 'Personalizado' : 'Padrão'}
                              </Badge>
                            </div>

                            <div className="flex items-center justify-center rounded-md border border-dashed bg-muted/30 p-4">
                              <div className="flex items-center gap-2 rounded-md border bg-sidebar px-3 py-2 shadow-xs">
                                <img
                                  src={branding.menuExpandedLogoDataUrl || defaultSquareLogo}
                                  alt="Pré-visualização do logo do menu expandido"
                                  className="size-8 shrink-0 rounded-md object-contain"
                                />
                                <div className="grid text-left text-sm leading-tight">
                                  <span className="font-semibold">Trigger Ops</span>
                                  <span className="text-xs text-muted-foreground">
                                    Orquestração &amp; Agentes
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <input
                            ref={menuExpandedInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                            className="hidden"
                            onChange={(e) => handleUploadBrandingImage(e, 'menuExpanded')}
                          />

                          {isAdmin && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={savingBrandingSlot !== null}
                                onClick={() => menuExpandedInputRef.current?.click()}
                              >
                                {savingBrandingSlot === 'menuExpanded' ? (
                                  <Loader2 className="mr-2 size-4 animate-spin" />
                                ) : (
                                  <Upload className="mr-2 size-4" />
                                )}
                                Enviar imagem
                              </Button>
                              {branding.menuExpandedLogoDataUrl && (
                                <AlertDialog>
                                  <AlertDialogTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={savingBrandingSlot !== null}
                                      >
                                        <RotateCcw className="mr-2 size-4" />
                                        Restaurar padrão
                                      </Button>
                                    }
                                  />
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>
                                        Remover logotipo personalizado do menu expandido?
                                      </AlertDialogTitle>
                                      <AlertDialogDescription>
                                        A imagem personalizada será removida e o ícone padrão do
                                        sistema voltará a ser utilizado quando o menu lateral estiver
                                        aberto.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction
                                        onClick={() => handleResetBrandingImage('menuExpanded')}
                                      >
                                        Remover imagem
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Versão Comprimida */}
                        <div className="flex flex-col justify-between space-y-4 rounded-lg border bg-muted/10 p-4">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h4 className="text-sm font-medium">Versão Comprimida</h4>
                                <p className="text-xs text-muted-foreground">
                                  Exibida quando o menu lateral está recolhido em modo ícone.
                                </p>
                              </div>
                              <Badge
                                variant={
                                  branding.menuCollapsedLogoDataUrl ? 'secondary' : 'outline'
                                }
                              >
                                {branding.menuCollapsedLogoDataUrl ? 'Personalizado' : 'Padrão'}
                              </Badge>
                            </div>

                            <div className="flex items-center justify-center rounded-md border border-dashed bg-muted/30 p-4">
                              <div className="flex size-12 items-center justify-center rounded-md border bg-sidebar shadow-xs">
                                <img
                                  src={branding.menuCollapsedLogoDataUrl || defaultSquareLogo}
                                  alt="Pré-visualização do logo do menu comprimido"
                                  className="size-8 shrink-0 rounded-md object-contain"
                                />
                              </div>
                            </div>
                          </div>

                          <input
                            ref={menuCollapsedInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                            className="hidden"
                            onChange={(e) => handleUploadBrandingImage(e, 'menuCollapsed')}
                          />

                          {isAdmin && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={savingBrandingSlot !== null}
                                onClick={() => menuCollapsedInputRef.current?.click()}
                              >
                                {savingBrandingSlot === 'menuCollapsed' ? (
                                  <Loader2 className="mr-2 size-4 animate-spin" />
                                ) : (
                                  <Upload className="mr-2 size-4" />
                                )}
                                Enviar imagem
                              </Button>
                              {branding.menuCollapsedLogoDataUrl && (
                                <AlertDialog>
                                  <AlertDialogTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={savingBrandingSlot !== null}
                                      >
                                        <RotateCcw className="mr-2 size-4" />
                                        Restaurar padrão
                                      </Button>
                                    }
                                  />
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>
                                        Remover logotipo personalizado do menu comprimido?
                                      </AlertDialogTitle>
                                      <AlertDialogDescription>
                                        A imagem personalizada será removida e o ícone padrão do
                                        sistema voltará a ser utilizado quando o menu lateral estiver
                                        recolhido.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction
                                        onClick={() => handleResetBrandingImage('menuCollapsed')}
                                      >
                                        Remover imagem
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {isAdmin && (
          <TabsContent value="users" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base">Usuários do Sistema</CardTitle>
                  <CardDescription>
                    Adicione novos usuários convidados e gerencie permissões de acesso.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <SelectionCountBadge
                    selectedCount={usersSelection.selectedCount}
                    onClearSelection={usersSelection.clearSelection}
                  />
                  <BulkDeleteActionsMenu
                    selectedCount={usersSelection.selectedCount}
                    singularLabel="usuário"
                    pluralLabel="usuários"
                    gender="m"
                    size="sm"
                    confirmDescription={
                      usersSelection.selectedCount === 1
                        ? 'A conta do usuário selecionado e suas API Keys serão removidas permanentemente.'
                        : `As contas dos ${usersSelection.selectedCount} usuários selecionados e suas API Keys serão removidas permanentemente.`
                    }
                    onConfirmDelete={handleBulkDeleteUsers}
                  />
                  <ViewModeToggle value={usersViewMode} onChange={setUsersViewMode} />
                  <Dialog open={userDialogOpen} onOpenChange={setUserDialogOpen}>
                  <DialogTrigger
                    render={
                      <Button size="sm">
                        <UserPlus className="mr-2 size-4" />
                        Novo Usuário
                      </Button>
                    }
                  />
                  <DialogContent>
                    <form onSubmit={handleCreateUser}>
                      <DialogHeader>
                        <DialogTitle>Adicionar usuário convidado</DialogTitle>
                        <DialogDescription>
                          Defina os dados e o perfil de acesso do novo usuário. Ele poderá alterar a
                          própria senha após o login.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="my-4 space-y-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="user-name">Nome</Label>
                          <Input
                            id="user-name"
                            placeholder="Ex: Operador Plantão"
                            value={newUserName}
                            onChange={(e) => setNewUserName(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="user-email">E-mail</Label>
                          <Input
                            id="user-email"
                            type="email"
                            placeholder="operador@dominio.com.br"
                            value={newUserEmail}
                            onChange={(e) => setNewUserEmail(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="user-password">Senha inicial (mínimo 8 caracteres)</Label>
                          <Input
                            id="user-password"
                            type="password"
                            placeholder="••••••••"
                            value={newUserPassword}
                            onChange={(e) => setNewUserPassword(e.target.value)}
                            required
                            minLength={8}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Perfil de acesso</Label>
                          <Select
                            value={newUserRole}
                            onValueChange={(val) => {
                              if (val) setNewUserRole(val as UserRole)
                            }}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue>{ROLE_OPTION_LABELS[newUserRole]}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ADMIN">{ROLE_OPTION_LABELS.ADMIN}</SelectItem>
                              <SelectItem value="OPERATOR">{ROLE_OPTION_LABELS.OPERATOR}</SelectItem>
                              <SelectItem value="VIEWER">{ROLE_OPTION_LABELS.VIEWER}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setUserDialogOpen(false)}
                        >
                          Cancelar
                        </Button>
                        <Button type="submit" disabled={creatingUser}>
                          {creatingUser ? 'Criando...' : 'Criar usuário'}
                        </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
                </div>
              </CardHeader>

              <CardContent>
                {usersViewMode === 'table' ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={usersSelection.allVisibleSelected}
                            indeterminate={usersSelection.someVisibleSelected}
                            onCheckedChange={() => usersSelection.toggleAllVisible()}
                            disabled={loadingUsers || userIds.length === 0}
                            aria-label="Selecionar todos os usuários listados"
                          />
                        </TableHead>
                        <TableHead>Nome</TableHead>
                        <TableHead>E-mail</TableHead>
                        <TableHead>Perfil</TableHead>
                        <TableHead>Ativo</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingUsers ? (
                        <TableRow>
                          <TableCell colSpan={6}>
                            <LoadingState compact />
                          </TableCell>
                        </TableRow>
                      ) : (
                        users.map((u) => {
                          const isSelf = u.id === currentUserId
                          return (
                            <TableRow
                              key={u.id}
                              data-state={usersSelection.isSelected(u.id) ? 'selected' : undefined}
                            >
                              <TableCell className="w-10">
                                <Checkbox
                                  checked={usersSelection.isSelected(u.id)}
                                  disabled={isSelf}
                                  onCheckedChange={(checked) =>
                                    usersSelection.toggleOne(u.id, Boolean(checked))
                                  }
                                  aria-label={`Selecionar usuário ${u.name}`}
                                />
                              </TableCell>
                              <TableCell className="font-medium">
                                {u.name}{' '}
                                {isSelf && (
                                  <Badge variant="outline" className="ml-1 text-[10px]">
                                    Você
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">{u.email}</TableCell>
                              <TableCell>
                                <Select
                                  value={u.role}
                                  onValueChange={(val) => {
                                    if (val) handleChangeUserRole(u, val as UserRole)
                                  }}
                                >
                                  <SelectTrigger className="h-8 w-40">
                                    <SelectValue>{ROLE_LABELS[u.role]}</SelectValue>
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="ADMIN">Administrador</SelectItem>
                                    <SelectItem value="OPERATOR">Operador</SelectItem>
                                    <SelectItem value="VIEWER">Visualizador</SelectItem>
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              <TableCell>
                                <Switch
                                  checked={u.isActive}
                                  disabled={isSelf}
                                  onCheckedChange={(checked) => handleToggleUserActive(u, checked)}
                                />
                              </TableCell>
                              <TableCell className="text-right">
                                <AlertDialog>
                                  <AlertDialogTrigger
                                    render={
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        disabled={isSelf}
                                        aria-label="Remover usuário"
                                      >
                                        <Trash2 className="size-4 text-destructive" />
                                      </Button>
                                    }
                                  />
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>Remover usuário?</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        A conta de <strong>{u.name}</strong> ({u.email}) e suas API
                                        Keys serão removidas permanentemente.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction onClick={() => handleDeleteUser(u.id)}>
                                        Remover
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              </TableCell>
                            </TableRow>
                          )
                        })
                      )}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {users.map((u) => {
                      const isSelf = u.id === currentUserId
                      return (
                        <Card
                          key={u.id}
                          className={`flex flex-col justify-between ${
                            usersSelection.isSelected(u.id) ? 'ring-2 ring-primary/40' : ''
                          }`}
                        >
                          <CardHeader className="pb-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Checkbox
                                  checked={usersSelection.isSelected(u.id)}
                                  disabled={isSelf}
                                  onCheckedChange={(checked) =>
                                    usersSelection.toggleOne(u.id, Boolean(checked))
                                  }
                                  aria-label={`Selecionar usuário ${u.name}`}
                                />
                                <CardTitle className="text-sm">{u.name}</CardTitle>
                              </div>
                              {isSelf && (
                                <Badge variant="outline" className="text-[10px]">
                                  Você
                                </Badge>
                              )}
                            </div>
                            <CardDescription className="text-xs">{u.email}</CardDescription>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <Select
                              value={u.role}
                              onValueChange={(val) => {
                                if (val) handleChangeUserRole(u, val as UserRole)
                              }}
                            >
                              <SelectTrigger className="h-8 w-full">
                                <SelectValue>{ROLE_LABELS[u.role]}</SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ADMIN">Administrador</SelectItem>
                                <SelectItem value="OPERATOR">Operador</SelectItem>
                                <SelectItem value="VIEWER">Visualizador</SelectItem>
                              </SelectContent>
                            </Select>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-muted-foreground">Conta ativa</span>
                              <Switch
                                checked={u.isActive}
                                disabled={isSelf}
                                onCheckedChange={(checked) => handleToggleUserActive(u, checked)}
                              />
                            </div>
                          </CardContent>
                          <CardFooter className="justify-end border-t pt-3">
                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={isSelf}
                                    className="text-destructive"
                                  >
                                    <Trash2 className="mr-1.5 size-3.5" />
                                    Remover
                                  </Button>
                                }
                              />
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Remover usuário?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    A conta de <strong>{u.name}</strong> ({u.email}) e suas API Keys
                                    serão removidas permanentemente.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDeleteUser(u.id)}>
                                    Remover
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </CardFooter>
                        </Card>
                      )
                    })}
                  </div>
                )}

                {(usersViewMode === 'table' || users.length > 0) && (
                  <TablePaginationBar
                    total={usersTotal}
                    page={usersPag.page}
                    perPage={usersPag.perPage}
                    totalPages={usersTotalPages}
                    onPageChange={usersPag.setPage}
                    onPerPageChange={usersPag.setPerPage}
                    disabled={loadingUsers}
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="artifacts" className="space-y-4">
          {loadingArtifactsSettings || !artifactsSettings ? (
            <Card>
              <CardContent className="py-8">
                <LoadingState compact />
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Armazenamento e Limite de Artefatos
                    </CardTitle>
                    <CardDescription>
                      Defina o tamanho máximo permitido para os arquivos gerados como artefatos nas
                      execuções.
                    </CardDescription>
                  </div>
                  {isAdmin && artifactsSettings.isCustom && (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingArtifactsSettings}
                          >
                            <RotateCcw className="mr-1.5 size-3.5" />
                            Restaurar padrões
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Restaurar padrões de artefatos?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            Todas as extensões personalizadas adicionadas e os ajustes de permissão
                            ou limite máximo serão descartados, retornando à configuração original
                            do sistema.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={handleResetArtifactsSettings}>
                            Restaurar padrões
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={handleSaveMaxArtifactSize}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <div className="w-full space-y-1.5 sm:w-72">
                      <Label htmlFor="artifacts-max-mb" className="whitespace-nowrap">
                        Tamanho máximo por arquivo (MB)
                      </Label>
                      <Input
                        id="artifacts-max-mb"
                        type="number"
                        min={1}
                        max={200}
                        value={maxSizeDraft}
                        onChange={(e) => setMaxSizeDraft(e.target.value)}
                        disabled={!isAdmin || savingArtifactsSettings}
                        required
                      />
                    </div>
                    {isAdmin && (
                      <Button type="submit" size="sm" disabled={savingArtifactsSettings}>
                        <Save className="mr-1.5 size-3.5" />
                        Salvar limite
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>

              {isAdmin && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Adicionar Nova Extensão</CardTitle>
                    <CardDescription>
                      Cadastre novos formatos de arquivo que os agentes e automações poderão gerar
                      como artefatos.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={handleAddExtension}
                      className="grid gap-3 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="new-ext-code">Extensão</Label>
                        <Input
                          id="new-ext-code"
                          placeholder=".csv ou .parquet"
                          value={newExtInput}
                          onChange={(e) => handleNewExtChange(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="font-mono text-xs"
                          required
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-4">
                        <Label htmlFor="new-ext-label">Descrição</Label>
                        <Input
                          id="new-ext-label"
                          placeholder="Ex: Dados Apache Parquet"
                          value={newExtLabel}
                          onChange={(e) => setNewExtLabel(e.target.value)}
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-3">
                        <Label htmlFor="new-ext-mime">MIME Type</Label>
                        <Input
                          id="new-ext-mime"
                          placeholder="text/csv"
                          value={newExtMime}
                          onChange={(e) => setNewExtMime(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="font-mono text-xs"
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-3">
                        <Label htmlFor="new-ext-mode">Modo do arquivo</Label>
                        <Select
                          value={newExtBinary}
                          onValueChange={(val) => {
                            if (val === 'text' || val === 'binary') {
                              setNewExtBinary(val)
                              if (val === 'binary' && newExtMime === 'text/plain') {
                                setNewExtMime('application/octet-stream')
                              }
                            }
                          }}
                        >
                          <SelectTrigger id="new-ext-mode" className="w-full">
                            <SelectValue>
                              {newExtBinary === 'binary'
                                ? 'Binário (XLSX, PDF, ZIP...)'
                                : 'Texto UTF-8 (MD, CSV, JSON...)'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="text">
                              Texto UTF-8 (sanitizado e pré-visualizável)
                            </SelectItem>
                            <SelectItem value="binary">
                              Binário (preservado byte a byte para download)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="sm:col-span-12 flex justify-end">
                        <Button type="submit" size="sm" disabled={savingArtifactsSettings}>
                          <Plus className="mr-1.5 size-4" />
                          Adicionar extensão
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        Extensões Permitidas para Geração de Artefatos
                      </CardTitle>
                      <CardDescription>
                        Apenas as extensões habilitadas na lista abaixo podem ser geradas pelos
                        agentes de IA e disponibilizadas ao final das execuções.
                      </CardDescription>
                    </div>
                    <Badge variant="secondary">
                      {artifactsSettings.extensions.filter((e) => e.enabled).length} de{' '}
                      {artifactsSettings.extensions.length} ativas
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <DataListToolbar
                    searchValue={extensionSearch}
                    onSearchChange={setExtensionSearch}
                    searchPlaceholder="Buscar extensão, descrição ou MIME (ex: csv, json)..."
                    searchAriaLabel="Buscar extensão de artefato"
                    selectedCount={isAdmin ? artifactExtSelection.selectedCount : 0}
                    onClearSelection={artifactExtSelection.clearSelection}
                    toolbarActions={
                      isAdmin ? (
                        <BulkDeleteActionsMenu
                          selectedCount={artifactExtSelection.selectedCount}
                          singularLabel="extensão"
                          pluralLabel="extensões"
                          gender="f"
                          confirmDescription={
                            artifactExtSelection.selectedCount === 1
                              ? 'A extensão selecionada será removida da lista e deixará de ser permitida na geração de artefatos pelas execuções.'
                              : `As ${artifactExtSelection.selectedCount} extensões selecionadas serão removidas da lista e deixarão de ser permitidas na geração de artefatos pelas execuções.`
                          }
                          onConfirmDelete={handleBulkRemoveArtifactExtensions}
                        />
                      ) : undefined
                    }
                  />

                  <Table>
                    <TableHeader>
                      <TableRow>
                        {isAdmin && (
                          <TableHead className="w-10">
                            <Checkbox
                              checked={artifactExtSelection.allVisibleSelected}
                              indeterminate={artifactExtSelection.someVisibleSelected}
                              onCheckedChange={() => artifactExtSelection.toggleAllVisible()}
                              disabled={
                                savingArtifactsSettings ||
                                filteredArtifactExtensions.length === 0
                              }
                              aria-label="Selecionar todas as extensões de artefato listadas"
                            />
                          </TableHead>
                        )}
                        <TableHead>Extensão</TableHead>
                        <TableHead>Descrição</TableHead>
                        <TableHead>Tipo / MIME</TableHead>
                        <TableHead>Permitida</TableHead>
                        {isAdmin && <TableHead className="text-right">Ações</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedArtifactExtensions.items.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={isAdmin ? 6 : 4}
                            className="py-8 text-center text-sm text-muted-foreground"
                          >
                            Nenhuma extensão encontrada para &ldquo;{extensionSearch.trim()}&rdquo;.
                          </TableCell>
                        </TableRow>
                      ) : (
                        pagedArtifactExtensions.items.map((rule) => (
                          <TableRow
                            key={rule.ext}
                            data-state={
                              isAdmin && artifactExtSelection.isSelected(rule.ext)
                                ? 'selected'
                                : undefined
                            }
                          >
                            {isAdmin && (
                              <TableCell className="w-10">
                                <Checkbox
                                  checked={artifactExtSelection.isSelected(rule.ext)}
                                  disabled={savingArtifactsSettings}
                                  onCheckedChange={(checked) =>
                                    artifactExtSelection.toggleOne(rule.ext, Boolean(checked))
                                  }
                                  aria-label={`Selecionar extensão ${rule.ext}`}
                                />
                              </TableCell>
                            )}
                            <TableCell className="font-mono text-xs font-semibold">
                              <Badge variant={rule.enabled ? 'default' : 'outline'} className="font-mono">
                                {rule.ext}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm font-medium">{rule.label}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="secondary" className="text-[10px]">
                                  {rule.isBinary ? 'Binário' : 'Texto UTF-8'}
                                </Badge>
                                <span className="font-mono">{rule.mimeType}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={rule.enabled}
                                  disabled={!isAdmin || savingArtifactsSettings}
                                  onCheckedChange={(checked) =>
                                    handleToggleExtension(rule.ext, checked)
                                  }
                                  aria-label={`Permitir geração de artefatos ${rule.ext}`}
                                />
                                <span className="text-xs text-muted-foreground">
                                  {rule.enabled ? 'Permitida' : 'Bloqueada'}
                                </span>
                              </div>
                            </TableCell>
                            {isAdmin && (
                              <TableCell className="text-right">
                                <AlertDialog>
                                  <AlertDialogTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        disabled={savingArtifactsSettings}
                                        title={`Remover extensão ${rule.ext}`}
                                        aria-label={`Remover extensão ${rule.ext}`}
                                      >
                                        <Trash2 className="size-4 text-destructive" />
                                      </Button>
                                    }
                                  />
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>
                                        Remover extensão {rule.ext}?
                                      </AlertDialogTitle>
                                      <AlertDialogDescription>
                                        A extensão <strong>{rule.ext}</strong> ({rule.label}) será
                                        removida da lista e deixará de ser permitida na geração de
                                        artefatos pelas execuções.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction
                                        onClick={() => handleRemoveExtension(rule.ext)}
                                      >
                                        Remover
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              </TableCell>
                            )}
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>

                  <TablePaginationBar
                    total={pagedArtifactExtensions.total}
                    page={pagedArtifactExtensions.page}
                    perPage={pagedArtifactExtensions.perPage}
                    totalPages={pagedArtifactExtensions.totalPages}
                    onPageChange={setArtExtPage}
                    onPerPageChange={setArtExtPerPage}
                    disabled={savingArtifactsSettings}
                  />
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="attachments" className="space-y-4">
          {loadingAttachmentsSettings || !attachmentsSettings ? (
            <Card>
              <CardContent className="py-8">
                <LoadingState compact />
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Armazenamento, Retenção e Limite de Anexos
                    </CardTitle>
                    <CardDescription>
                      Controle o limite de tamanho e a retenção em disco dos arquivos enviados como
                      insumos de entrada em Automações, Execuções manuais e Playground.
                    </CardDescription>
                  </div>
                  {isAdmin && attachmentsSettings.isCustom && (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingAttachmentsSettings}
                          >
                            <RotateCcw className="mr-1.5 size-3.5" />
                            Restaurar padrões
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Restaurar padrões de anexos?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            As extensões personalizadas, ajustes de retenção e limite máximo de
                            anexos retornarão à configuração original do sistema.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={handleResetAttachmentsSettings}>
                            Restaurar padrões
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="flex items-start justify-between gap-4 rounded-lg border bg-muted/20 p-4">
                    <div className="space-y-1">
                      <Label
                        htmlFor="persist-exec-attachments"
                        className="text-sm font-medium leading-none"
                      >
                        Persistir anexos de Execuções avulsas e Playground no container
                      </Label>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Quando ativada (padrão), todos os anexos ficam salvos no volume do container
                        para consulta e download posterior no histórico. Ao desativar para
                        economizar espaço em disco, os anexos avulsos continuam acessíveis ao agente
                        durante a execução, mas o arquivo físico é apagado automaticamente ao
                        encerrar (anexos fixos cadastrados em Automações permanecem salvos para Cron
                        e Webhooks).
                      </p>
                    </div>
                    <Switch
                      id="persist-exec-attachments"
                      checked={attachmentsSettings.persistExecutionAttachments}
                      disabled={!isAdmin || savingAttachmentsSettings}
                      onCheckedChange={handleTogglePersistExecutionAttachments}
                    />
                  </div>

                  <form
                    onSubmit={handleSaveMaxAttachmentSize}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <div className="w-full space-y-1.5 sm:w-72">
                      <Label htmlFor="attachments-max-mb" className="whitespace-nowrap">
                        Tamanho máximo por anexo (MB)
                      </Label>
                      <Input
                        id="attachments-max-mb"
                        type="number"
                        min={1}
                        max={200}
                        value={attMaxSizeDraft}
                        onChange={(e) => setAttMaxSizeDraft(e.target.value)}
                        disabled={!isAdmin || savingAttachmentsSettings}
                        required
                      />
                    </div>
                    {isAdmin && (
                      <Button type="submit" size="sm" disabled={savingAttachmentsSettings}>
                        <Save className="mr-1.5 size-3.5" />
                        Salvar limite
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>

              {isAdmin && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Adicionar Nova Extensão de Anexo</CardTitle>
                    <CardDescription>
                      Cadastre novos formatos de arquivo aceitos para upload como anexos de entrada.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={handleAddAttachmentExtension}
                      className="grid gap-3 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="new-att-ext-code">Extensão</Label>
                        <Input
                          id="new-att-ext-code"
                          placeholder=".pdf ou .docx"
                          value={newAttExtInput}
                          onChange={(e) => handleNewAttExtChange(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="font-mono text-xs"
                          required
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-4">
                        <Label htmlFor="new-att-ext-label">Descrição</Label>
                        <Input
                          id="new-att-ext-label"
                          placeholder="Ex: Documento Word (DOCX)"
                          value={newAttExtLabel}
                          onChange={(e) => setNewAttExtLabel(e.target.value)}
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-3">
                        <Label htmlFor="new-att-ext-mime">MIME Type</Label>
                        <Input
                          id="new-att-ext-mime"
                          placeholder="application/pdf"
                          value={newAttExtMime}
                          onChange={(e) => setNewAttExtMime(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="font-mono text-xs"
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-3">
                        <Label htmlFor="new-att-ext-mode">Modo do arquivo</Label>
                        <Select
                          value={newAttExtBinary}
                          onValueChange={(val) => {
                            if (val === 'text' || val === 'binary') {
                              setNewAttExtBinary(val)
                              if (val === 'binary' && newAttExtMime === 'text/plain') {
                                setNewAttExtMime('application/octet-stream')
                              }
                            }
                          }}
                        >
                          <SelectTrigger id="new-att-ext-mode" className="w-full">
                            <SelectValue>
                              {newAttExtBinary === 'binary'
                                ? 'Binário (PDF, XLSX, DOCX, PNG...)'
                                : 'Texto UTF-8 (MD, CSV, JSON...)'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="text">
                              Texto UTF-8 (leitura textual direta)
                            </SelectItem>
                            <SelectItem value="binary">
                              Binário (multimodal / extração estruturada)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex justify-end sm:col-span-12">
                        <Button type="submit" size="sm" disabled={savingAttachmentsSettings}>
                          <Plus className="mr-1.5 size-4" />
                          Adicionar extensão
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        Extensões Permitidas para Anexos de Entrada
                      </CardTitle>
                      <CardDescription>
                        Apenas arquivos com as extensões ativas abaixo podem ser enviados nas
                        Automações, Execuções e Playground.
                      </CardDescription>
                    </div>
                    <Badge variant="secondary">
                      {attachmentsSettings.extensions.filter((e) => e.enabled).length} de{' '}
                      {attachmentsSettings.extensions.length} ativas
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <DataListToolbar
                    searchValue={attExtensionSearch}
                    onSearchChange={setAttExtensionSearch}
                    searchPlaceholder="Buscar extensão, descrição ou MIME (ex: pdf, xlsx, png)..."
                    searchAriaLabel="Buscar extensão de anexo"
                    selectedCount={isAdmin ? attachmentExtSelection.selectedCount : 0}
                    onClearSelection={attachmentExtSelection.clearSelection}
                    toolbarActions={
                      isAdmin ? (
                        <BulkDeleteActionsMenu
                          selectedCount={attachmentExtSelection.selectedCount}
                          singularLabel="extensão"
                          pluralLabel="extensões"
                          gender="f"
                          confirmDescription={
                            attachmentExtSelection.selectedCount === 1
                              ? 'A extensão selecionada será removida da lista e deixará de ser aceita no upload de anexos.'
                              : `As ${attachmentExtSelection.selectedCount} extensões selecionadas serão removidas da lista e deixarão de ser aceitas no upload de anexos.`
                          }
                          onConfirmDelete={handleBulkRemoveAttachmentExtensions}
                        />
                      ) : undefined
                    }
                  />

                  <Table>
                    <TableHeader>
                      <TableRow>
                        {isAdmin && (
                          <TableHead className="w-10">
                            <Checkbox
                              checked={attachmentExtSelection.allVisibleSelected}
                              indeterminate={attachmentExtSelection.someVisibleSelected}
                              onCheckedChange={() => attachmentExtSelection.toggleAllVisible()}
                              disabled={
                                savingAttachmentsSettings ||
                                filteredAttachmentExtensions.length === 0
                              }
                              aria-label="Selecionar todas as extensões de anexo listadas"
                            />
                          </TableHead>
                        )}
                        <TableHead>Extensão</TableHead>
                        <TableHead>Descrição</TableHead>
                        <TableHead>Tipo / MIME</TableHead>
                        <TableHead>Permitida</TableHead>
                        {isAdmin && <TableHead className="text-right">Ações</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedAttachmentExtensions.items.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={isAdmin ? 6 : 4}
                            className="py-8 text-center text-sm text-muted-foreground"
                          >
                            Nenhuma extensão encontrada para &ldquo;{attExtensionSearch.trim()}&rdquo;.
                          </TableCell>
                        </TableRow>
                      ) : (
                        pagedAttachmentExtensions.items.map((rule) => (
                          <TableRow
                            key={rule.ext}
                            data-state={
                              isAdmin && attachmentExtSelection.isSelected(rule.ext)
                                ? 'selected'
                                : undefined
                            }
                          >
                            {isAdmin && (
                              <TableCell className="w-10">
                                <Checkbox
                                  checked={attachmentExtSelection.isSelected(rule.ext)}
                                  disabled={savingAttachmentsSettings}
                                  onCheckedChange={(checked) =>
                                    attachmentExtSelection.toggleOne(rule.ext, Boolean(checked))
                                  }
                                  aria-label={`Selecionar extensão ${rule.ext}`}
                                />
                              </TableCell>
                            )}
                            <TableCell className="font-mono text-xs font-semibold">
                              <Badge
                                variant={rule.enabled ? 'default' : 'outline'}
                                className="font-mono"
                              >
                                {rule.ext}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm font-medium">{rule.label}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="secondary" className="text-[10px]">
                                  {rule.isBinary ? 'Binário' : 'Texto UTF-8'}
                                </Badge>
                                <span className="font-mono">{rule.mimeType}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={rule.enabled}
                                  disabled={!isAdmin || savingAttachmentsSettings}
                                  onCheckedChange={(checked) =>
                                    handleToggleAttachmentExtension(rule.ext, checked)
                                  }
                                  aria-label={`Permitir upload de anexos ${rule.ext}`}
                                />
                                <span className="text-xs text-muted-foreground">
                                  {rule.enabled ? 'Permitida' : 'Bloqueada'}
                                </span>
                              </div>
                            </TableCell>
                            {isAdmin && (
                              <TableCell className="text-right">
                                <AlertDialog>
                                  <AlertDialogTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        disabled={savingAttachmentsSettings}
                                        title={`Remover extensão ${rule.ext}`}
                                        aria-label={`Remover extensão ${rule.ext}`}
                                      >
                                        <Trash2 className="size-4 text-destructive" />
                                      </Button>
                                    }
                                  />
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>
                                        Remover extensão {rule.ext}?
                                      </AlertDialogTitle>
                                      <AlertDialogDescription>
                                        A extensão <strong>{rule.ext}</strong> ({rule.label}) será
                                        removida da lista e deixará de ser aceita no upload de
                                        anexos.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction
                                        onClick={() => handleRemoveAttachmentExtension(rule.ext)}
                                      >
                                        Remover
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              </TableCell>
                            )}
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>

                  <TablePaginationBar
                    total={pagedAttachmentExtensions.total}
                    page={pagedAttachmentExtensions.page}
                    perPage={pagedAttachmentExtensions.perPage}
                    totalPages={pagedAttachmentExtensions.totalPages}
                    onPageChange={setAttExtPage}
                    onPerPageChange={setAttExtPerPage}
                    disabled={savingAttachmentsSettings}
                  />
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
