import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react'
import { SelectionCountBadge } from '@/components/data-list-toolbar'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { useAuth } from '@/contexts/auth-context'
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
  type CreatedApiKey,
  type ManagedUser,
  type PromptTemplateConfig,
  type UserRole,
} from '@/lib/api'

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
  const [brandingMsg, setBrandingMsg] = useState<{
    type: 'ok' | 'error'
    text: string
  } | null>(null)
  const loginLogoInputRef = useRef<HTMLInputElement | null>(null)
  const menuExpandedInputRef = useRef<HTMLInputElement | null>(null)
  const menuCollapsedInputRef = useRef<HTMLInputElement | null>(null)

  // Estado Prompt Global
  const [promptConfig, setPromptConfig] = useState<PromptTemplateConfig | null>(null)
  const [promptDraft, setPromptDraft] = useState('')
  const [loadingPrompt, setLoadingPrompt] = useState(true)
  const [savingPrompt, setSavingPrompt] = useState(false)
  const [promptMsg, setPromptMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const promptRef = useRef<HTMLTextAreaElement | null>(null)

  // Estado API Keys
  const [keys, setKeys] = useState<ApiKeyItem[]>([])
  const [keysViewMode, setKeysViewMode] = useViewMode('settings_apikeys', 'table')
  const [loadingKeys, setLoadingKeys] = useState(true)
  const [keyDialogOpen, setKeyDialogOpen] = useState(false)
  const [newKeyName, setNewKeyName] = useState('')
  const [creatingKey, setCreatingKey] = useState(false)
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null)
  const [copied, setCopied] = useState(false)
  const [keyError, setKeyError] = useState<string | null>(null)

  // Estado Usuários (ADMIN)
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [usersViewMode, setUsersViewMode] = useViewMode('settings_users', 'table')
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [userDialogOpen, setUserDialogOpen] = useState(false)
  const [newUserName, setNewUserName] = useState('')
  const [newUserEmail, setNewUserEmail] = useState('')
  const [newUserPassword, setNewUserPassword] = useState('')
  const [newUserRole, setNewUserRole] = useState<UserRole>('OPERATOR')
  const [creatingUser, setCreatingUser] = useState(false)
  const [userError, setUserError] = useState<string | null>(null)

  const keyIds = useMemo(() => keys.map((k) => k.id), [keys])
  const keysSelection = useRowSelection(keyIds, 'settings_apikeys')

  const userIds = useMemo(() => users.map((u) => u.id), [users])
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

  const handleSelectColorTheme = async (nextTheme: ColorThemeId) => {
    if (nextTheme === colorTheme) return
    setSavingBrandingSlot('colorTheme')
    setBrandingMsg(null)
    try {
      await updateBranding({ colorTheme: nextTheme })
      const meta = COLOR_THEMES.find((t) => t.id === nextTheme)
      setBrandingMsg({
        type: 'ok',
        text:
          nextTheme === DEFAULT_COLOR_THEME
            ? 'Tema de cores restaurado para o padrão do sistema.'
            : `Tema de cores alterado para "${meta?.label || nextTheme}".`,
      })
    } catch (err) {
      setBrandingMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao atualizar tema de cores.',
      })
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
    setBrandingMsg(null)
    try {
      await updateBranding({ showLoginLogo: checked })
      setBrandingMsg({
        type: 'ok',
        text: checked
          ? 'Exibição do logo ativada na tela de login.'
          : 'Logo ocultado na tela de login.',
      })
    } catch (err) {
      setBrandingMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao atualizar configuração.',
      })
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
    setBrandingMsg(null)
    try {
      const dataUrl = await readFileAsDataUrl(file)
      if (slot === 'loginLogo') {
        await updateBranding({ loginLogoDataUrl: dataUrl })
        setBrandingMsg({ type: 'ok', text: 'Logo da tela de login atualizado com sucesso.' })
      } else if (slot === 'menuExpanded') {
        await updateBranding({ menuExpandedLogoDataUrl: dataUrl })
        setBrandingMsg({
          type: 'ok',
          text: 'Logo do menu (versão expandida) atualizado com sucesso.',
        })
      } else {
        await updateBranding({ menuCollapsedLogoDataUrl: dataUrl })
        setBrandingMsg({
          type: 'ok',
          text: 'Logo do menu (versão comprimida) atualizado com sucesso.',
        })
      }
    } catch (err) {
      setBrandingMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao enviar imagem.',
      })
    } finally {
      setSavingBrandingSlot(null)
    }
  }

  const handleResetBrandingImage = async (
    slot: 'loginLogo' | 'menuExpanded' | 'menuCollapsed',
  ) => {
    setSavingBrandingSlot(slot)
    setBrandingMsg(null)
    try {
      if (slot === 'loginLogo') {
        await updateBranding({ loginLogoDataUrl: null })
        setBrandingMsg({
          type: 'ok',
          text: 'Logo da tela de login restaurado para o padrão do sistema.',
        })
      } else if (slot === 'menuExpanded') {
        await updateBranding({ menuExpandedLogoDataUrl: null })
        setBrandingMsg({
          type: 'ok',
          text: 'Logo do menu (versão expandida) restaurado para o padrão do sistema.',
        })
      } else {
        await updateBranding({ menuCollapsedLogoDataUrl: null })
        setBrandingMsg({
          type: 'ok',
          text: 'Logo do menu (versão comprimida) restaurado para o padrão do sistema.',
        })
      }
    } catch (err) {
      setBrandingMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao restaurar imagem padrão.',
      })
    } finally {
      setSavingBrandingSlot(null)
    }
  }

  const loadKeys = async () => {
    setLoadingKeys(true)
    try {
      const data = await api.listApiKeys()
      setKeys(data)
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Erro ao carregar API Keys.')
    } finally {
      setLoadingKeys(false)
    }
  }

  const loadUsers = async () => {
    if (!isAdmin) return
    setLoadingUsers(true)
    try {
      const data = await api.listUsers()
      setUsers(data)
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Erro ao carregar usuários.')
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
      setPromptMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao carregar modelo de prompt.',
      })
    } finally {
      setLoadingPrompt(false)
    }
  }

  useEffect(() => {
    loadKeys()
    loadPromptTemplate()
    if (isAdmin) {
      loadUsers()
    }
  }, [isAdmin])

  const handleSavePromptTemplate = async (e: FormEvent) => {
    e.preventDefault()
    setSavingPrompt(true)
    setPromptMsg(null)
    try {
      const updated = await api.updatePromptTemplate(promptDraft)
      setPromptConfig(updated)
      setPromptDraft(updated.template)
      setPromptMsg({ type: 'ok', text: 'Modelo global de prompt salvo com sucesso.' })
    } catch (err) {
      setPromptMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar modelo de prompt.',
      })
    } finally {
      setSavingPrompt(false)
    }
  }

  const handleResetPromptTemplate = async () => {
    setSavingPrompt(true)
    setPromptMsg(null)
    try {
      const updated = await api.updatePromptTemplate(null)
      setPromptConfig(updated)
      setPromptDraft(updated.template)
      setPromptMsg({ type: 'ok', text: 'Modelo global restaurado para o padrão.' })
    } catch (err) {
      setPromptMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao restaurar modelo.',
      })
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
    setKeyError(null)
    try {
      const created = await api.createApiKey(newKeyName.trim())
      setCreatedKey(created)
      setNewKeyName('')
      setKeyDialogOpen(false)
      await loadKeys()
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Erro ao criar API Key.')
    } finally {
      setCreatingKey(false)
    }
  }

  const handleRevokeKey = async (id: string) => {
    try {
      await api.revokeApiKey(id)
      keysSelection.removeSelected(id)
      await loadKeys()
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Erro ao revogar API Key.')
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
    setUserError(null)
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
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário.')
    } finally {
      setCreatingUser(false)
    }
  }

  const handleToggleUserActive = async (target: ManagedUser, nextActive: boolean) => {
    setUserError(null)
    try {
      await api.updateUser(target.id, { isActive: nextActive })
      await loadUsers()
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Erro ao atualizar status do usuário.')
    }
  }

  const handleChangeUserRole = async (target: ManagedUser, nextRole: UserRole) => {
    setUserError(null)
    try {
      await api.updateUser(target.id, { role: nextRole })
      await loadUsers()
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Erro ao alterar perfil do usuário.')
    }
  }

  const handleDeleteUser = async (id: string) => {
    setUserError(null)
    try {
      await api.deleteUser(id)
      usersSelection.removeSelected(id)
      await loadUsers()
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Erro ao remover usuário.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Configurações</h1>
        <p className="text-sm text-muted-foreground">
          Gerencie chaves de API, modelo global de prompt, identidade visual (White Label) e usuários do sistema.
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
          {keyError && (
            <Alert variant="destructive">
              <AlertTitle>Erro</AlertTitle>
              <AlertDescription>{keyError}</AlertDescription>
            </Alert>
          )}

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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prompt" className="space-y-4">
          {promptMsg && (
            <Alert variant={promptMsg.type === 'error' ? 'destructive' : 'default'}>
              <AlertDescription>{promptMsg.text}</AlertDescription>
            </Alert>
          )}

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
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={savingPrompt || !promptConfig?.isCustom}
                        onClick={handleResetPromptTemplate}
                      >
                        <RotateCcw className="mr-2 size-4" />
                        Restaurar padrão
                      </Button>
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
          {brandingMsg && (
            <Alert variant={brandingMsg.type === 'error' ? 'destructive' : 'default'}>
              <AlertDescription>{brandingMsg.text}</AlertDescription>
            </Alert>
          )}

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
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={savingBrandingSlot !== null}
                              onClick={() => handleResetBrandingImage('loginLogo')}
                            >
                              <RotateCcw className="mr-2 size-4" />
                              Remover e restaurar padrão
                            </Button>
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
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={savingBrandingSlot !== null}
                                  onClick={() => handleResetBrandingImage('menuExpanded')}
                                >
                                  <RotateCcw className="mr-2 size-4" />
                                  Restaurar padrão
                                </Button>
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
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={savingBrandingSlot !== null}
                                  onClick={() => handleResetBrandingImage('menuCollapsed')}
                                >
                                  <RotateCcw className="mr-2 size-4" />
                                  Restaurar padrão
                                </Button>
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
            {userError && (
              <Alert variant="destructive">
                <AlertTitle>Erro</AlertTitle>
                <AlertDescription>{userError}</AlertDescription>
              </Alert>
            )}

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
                            disabled={loadingUsers || users.length === 0}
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
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
