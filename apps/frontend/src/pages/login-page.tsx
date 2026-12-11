import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, Lock } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/auth-context'
import {
  defaultLoginLogoDark,
  defaultLoginLogoLight,
  useBranding,
} from '@/contexts/branding-context'

export function LoginPage() {
  const { login } = useAuth()
  const { branding } = useBranding()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [isDark, setIsDark] = useState(
    () => localStorage.getItem('trigger_ops_theme') === 'dark',
  )

  useEffect(() => {
    const darkPref = localStorage.getItem('trigger_ops_theme') === 'dark'
    document.documentElement.classList.toggle('dark', darkPref)
    setIsDark(darkPref)
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação.')
    } finally {
      setSubmitting(false)
    }
  }

  const resolvedLoginLogo =
    branding.loginLogoDataUrl || (isDark ? defaultLoginLogoDark : defaultLoginLogoLight)

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-3">
          {branding.showLoginLogo && (
            <div className="flex w-full items-center justify-center pt-1">
              <img
                src={resolvedLoginLogo}
                alt="Logo da aplicação"
                className="mx-auto block max-h-14 w-auto max-w-full object-contain"
              />
            </div>
          )}
          <div className={branding.showLoginLogo ? 'text-center' : ''}>
            <CardTitle className="text-lg">Acessar plataforma</CardTitle>
            <CardDescription>Informe suas credenciais para entrar</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertTitle>Erro de acesso</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@dominio.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              <Lock className="mr-2 size-4" />
              {submitting ? 'Autenticando...' : 'Entrar'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
