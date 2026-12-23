import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bot,
  FileCode2,
  FileText,
  FlaskConical,
  FolderGit2,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Settings,
  Sun,
} from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { toastError, toastSuccess } from '@/components/ui/toast'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { useAuth } from '@/contexts/auth-context'
import { defaultSquareLogo, useBranding } from '@/contexts/branding-context'
import { resolveBackNavigation } from '@/contexts/list-state-context'
import { api } from '@/lib/api'

const NAV_ITEMS = [
  { title: 'Dashboard', to: '/', icon: LayoutDashboard, iconColor: 'text-sky-600 dark:text-sky-400' },
  { title: 'Automações', to: '/automations', icon: FileCode2, iconColor: 'text-violet-600 dark:text-violet-400' },
  { title: 'Playground', to: '/playground', icon: FlaskConical, iconColor: 'text-pink-600 dark:text-pink-400' },
  { title: 'Execuções', to: '/executions', icon: History, iconColor: 'text-emerald-600 dark:text-emerald-400' },
  { title: 'Artefatos', to: '/artifacts', icon: FileText, iconColor: 'text-fuchsia-600 dark:text-fuchsia-400' },
  { title: 'Hub de Credenciais', to: '/credentials', icon: KeyRound, iconColor: 'text-amber-600 dark:text-amber-400' },
  { title: 'Repositórios de Código', to: '/repositories', icon: FolderGit2, iconColor: 'text-orange-600 dark:text-orange-400' },
  { title: 'Provedores de IA', to: '/providers', icon: Bot, iconColor: 'text-indigo-600 dark:text-indigo-400' },
  { title: 'Canais', to: '/channels', icon: MessageSquare, iconColor: 'text-cyan-600 dark:text-cyan-400' },
  { title: 'Configurações', to: '/settings', icon: Settings, iconColor: 'text-slate-600 dark:text-slate-400' },
]

function SidebarBrandButton() {
  const { state, isMobile } = useSidebar()
  const { branding } = useBranding()
  const isCollapsed = !isMobile && state === 'collapsed'
  const logoSrc = isCollapsed
    ? branding.menuCollapsedLogoDataUrl || defaultSquareLogo
    : branding.menuExpandedLogoDataUrl || defaultSquareLogo

  return (
    <SidebarMenuButton size="lg" render={<Link to="/" />}>
      <div className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-md">
        <img
          src={logoSrc}
          alt="Logo Trigger Ops"
          className="size-8 object-contain"
        />
      </div>
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-semibold">Trigger Ops</span>
        <span className="truncate text-xs text-muted-foreground">Orquestração & Agentes</span>
      </div>
    </SidebarMenuButton>
  )
}

export function AppLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('trigger_ops_theme') === 'dark')
  const [pwdDialogOpen, setPwdDialogOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [pwdSaving, setPwdSaving] = useState(false)

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault()
    setPwdSaving(true)
    try {
      await api.changePassword(currentPassword, newPassword)
      toastSuccess('Senha atualizada com sucesso.')
      setCurrentPassword('')
      setNewPassword('')
      setPwdDialogOpen(false)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao alterar senha.')
    } finally {
      setPwdSaving(false)
    }
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    localStorage.setItem('trigger_ops_theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
    ) ?? NAV_ITEMS[0]

  const isPlatformMetrics = location.pathname === '/executions/metrics'
  const isExecutionDetail =
    !isPlatformMetrics && /^\/executions\/[^/]+$/.test(location.pathname)
  const executionBackNav = useMemo(
    () => resolveBackNavigation(location.state, '/executions', 'Execuções'),
    [location.state],
  )

  const isRepoGlobalMetrics = location.pathname === '/repositories/metrics'
  const isRepoSingleMetrics = /^\/repositories\/[^/]+\/metrics$/.test(location.pathname)
  const repoMetricsBackNav = useMemo(
    () => resolveBackNavigation(location.state, '/repositories', 'Repositórios de Código'),
    [location.state],
  )

  const initials = (user?.name || user?.email || 'AD')
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarBrandButton />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Navegação</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV_ITEMS.map((item) => {
                  const isActive =
                    item.to === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(item.to)
                  const Icon = item.icon
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        render={<Link to={item.to} />}
                        isActive={isActive}
                        tooltip={item.title}
                      >
                        <Icon className={item.iconColor} />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton size="lg">
                      <Avatar className="size-8 rounded-md">
                        <AvatarFallback className="rounded-md text-xs font-medium">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="grid flex-1 text-left text-sm leading-tight">
                        <span className="truncate font-medium">{user?.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{user?.email}</span>
                      </div>
                    </SidebarMenuButton>
                  }
                />
                <DropdownMenuContent side="top" align="start" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-medium leading-none text-foreground">
                          {user?.name}
                        </p>
                        <p className="text-xs leading-none text-muted-foreground">{user?.email}</p>
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate('/settings')}>
                    <Settings className="mr-2 size-4" />
                    <span>Configurações</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setPwdDialogOpen(true)
                    }}
                  >
                    <Lock className="mr-2 size-4" />
                    <span>Alterar senha</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={logout}
                  >
                    <LogOut className="mr-2 size-4" />
                    <span>Sair</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 h-4" />
            <Breadcrumb>
              <BreadcrumbList>
                {isPlatformMetrics ? (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink
                        render={
                          <Link
                            to={executionBackNav.returnPath}
                            state={executionBackNav.returnState}
                          />
                        }
                      >
                        {executionBackNav.returnLabel}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>Métricas do Trigger Ops</BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : isExecutionDetail ? (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink
                        render={
                          <Link
                            to={executionBackNav.returnPath}
                            state={executionBackNav.returnState}
                          />
                        }
                      >
                        {executionBackNav.returnLabel}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>Detalhes da Execução</BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : isRepoGlobalMetrics || isRepoSingleMetrics ? (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink
                        render={
                          <Link
                            to={repoMetricsBackNav.returnPath}
                            state={repoMetricsBackNav.returnState}
                          />
                        }
                      >
                        {repoMetricsBackNav.returnLabel}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>
                        {isRepoGlobalMetrics ? 'Métricas Gerais' : 'Métricas do Repositório'}
                      </BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : (
                  <BreadcrumbItem>
                    <BreadcrumbPage>{currentNav.title}</BreadcrumbPage>
                  </BreadcrumbItem>
                )}
              </BreadcrumbList>
            </Breadcrumb>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDarkMode((prev) => !prev)}
            aria-label="Alternar tema"
          >
            {darkMode ? (
              <Sun className="size-4 text-amber-500" />
            ) : (
              <Moon className="size-4 text-slate-600" />
            )}
          </Button>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </SidebarInset>

      <Dialog open={pwdDialogOpen} onOpenChange={setPwdDialogOpen}>
        <DialogContent>
          <form onSubmit={handleChangePassword}>
            <DialogHeader>
              <DialogTitle>Alterar senha</DialogTitle>
              <DialogDescription>
                Informe sua senha atual e defina uma nova senha com pelo menos 8 caracteres.
              </DialogDescription>
            </DialogHeader>
            <div className="my-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="cur-pwd">Senha atual</Label>
                <Input
                  id="cur-pwd"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-pwd">Nova senha</Label>
                <Input
                  id="new-pwd"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPwdDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={pwdSaving}>
                {pwdSaving ? 'Salvando...' : 'Salvar nova senha'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  )
}
