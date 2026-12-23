import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from '@/components/ui/toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider, useAuth } from '@/contexts/auth-context'
import { BrandingProvider } from '@/contexts/branding-context'
import { ListStateProvider } from '@/contexts/list-state-context'
import { AppLayout } from '@/layouts/app-layout'
import { ArtifactsPage } from '@/pages/artifacts-page'
import { AutomationsPage } from '@/pages/automations-page'
import { ChannelsPage } from '@/pages/channels-page'
import { CredentialsPage } from '@/pages/credentials-page'
import { DashboardPage } from '@/pages/dashboard-page'
import { ExecutionDetailPage } from '@/pages/execution-detail-page'
import { ExecutionsPage } from '@/pages/executions-page'
import { LoginPage } from '@/pages/login-page'
import { PlatformMetricsPage } from '@/pages/platform-metrics-page'
import { PlaygroundPage } from '@/pages/playground-page'
import { ProvidersPage } from '@/pages/providers-page'
import { PublicArtifactPage } from '@/pages/public-artifact-page'
import { RepositoriesGlobalMetricsPage } from '@/pages/repositories-global-metrics-page'
import { RepositoriesPage } from '@/pages/repositories-page'
import { RepositoryMetricsPage } from '@/pages/repository-metrics-page'
import { SettingsPage } from '@/pages/settings-page'
import { SetupPage } from '@/pages/setup-page'

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, needsSetup } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
        Carregando sessão...
      </div>
    )
  }
  if (needsSetup) {
    return <Navigate to="/setup" replace />
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

function LoginRoute() {
  const { user, loading, needsSetup } = useAuth()
  if (loading) return null
  if (needsSetup) return <Navigate to="/setup" replace />
  if (user) return <Navigate to="/" replace />
  return <LoginPage />
}

function SetupRoute() {
  const { user, loading, needsSetup } = useAuth()
  if (loading) return null
  if (!needsSetup) return <Navigate to={user ? '/' : '/login'} replace />
  return <SetupPage />
}

export function App() {
  return (
    <Toaster>
      <TooltipProvider>
        <BrandingProvider>
        <AuthProvider>
          <BrowserRouter>
            <ListStateProvider>
              <Routes>
                <Route path="/setup" element={<SetupRoute />} />
                <Route path="/login" element={<LoginRoute />} />
                <Route path="/p/artifacts/:token" element={<PublicArtifactPage mode="single" />} />
                <Route
                  path="/p/executions/:token/artifacts"
                  element={<PublicArtifactPage mode="execution" />}
                />
                <Route
                  path="/"
                  element={
                    <RequireAuth>
                      <AppLayout />
                    </RequireAuth>
                  }
                >
                  <Route index element={<DashboardPage />} />
                  <Route path="automations" element={<AutomationsPage />} />
                  <Route path="playground" element={<PlaygroundPage />} />
                  <Route path="executions" element={<ExecutionsPage />} />
                  <Route path="executions/metrics" element={<PlatformMetricsPage />} />
                  <Route path="executions/:id" element={<ExecutionDetailPage />} />
                  <Route path="artifacts" element={<ArtifactsPage />} />
                  <Route path="credentials" element={<CredentialsPage />} />
                  <Route path="repositories" element={<RepositoriesPage />} />
                  <Route path="repositories/metrics" element={<RepositoriesGlobalMetricsPage />} />
                  <Route path="repositories/:id/metrics" element={<RepositoryMetricsPage />} />
                  <Route path="providers" element={<ProvidersPage />} />
                  <Route path="channels" element={<ChannelsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </ListStateProvider>
          </BrowserRouter>
        </AuthProvider>
        </BrandingProvider>
      </TooltipProvider>
    </Toaster>
  )
}

export default App
