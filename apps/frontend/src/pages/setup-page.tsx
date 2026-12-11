import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/auth-context";
import {
  defaultLoginLogoDark,
  defaultLoginLogoLight,
  useBranding,
} from "@/contexts/branding-context";

export function SetupPage() {
  const { completeSetup } = useAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [isDark, setIsDark] = useState(
    () => localStorage.getItem("trigger_ops_theme") === "dark",
  );

  useEffect(() => {
    const darkPref = localStorage.getItem("trigger_ops_theme") === "dark";
    document.documentElement.classList.toggle("dark", darkPref);
    setIsDark(darkPref);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("A senha deve ter no mínimo 8 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("A confirmação de senha não confere.");
      return;
    }

    setSubmitting(true);
    try {
      await completeSetup(name, email, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao concluir o setup inicial.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resolvedLoginLogo =
    branding.loginLogoDataUrl ||
    (isDark ? defaultLoginLogoDark : defaultLoginLogoLight);

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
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
          <div className={branding.showLoginLogo ? "text-center" : ""}>
            <CardTitle className="text-lg">Configuração Inicial</CardTitle>
            <CardDescription>Primeiro Acesso</CardDescription>
          </div>
          <p className="text-xs text-muted-foreground">
            Crie a conta de administrador principal. Após esta etapa, novos
            usuários poderão ser adicionados em Configurações.
          </p>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertTitle>Não foi possível continuar</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="setup-name">Nome completo</Label>
              <Input
                id="setup-name"
                placeholder="Ex: Administrador Infra"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="setup-email">E-mail</Label>
              <Input
                id="setup-email"
                type="email"
                placeholder="admin@dominio.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="setup-password">
                Senha (mínimo 8 caracteres)
              </Label>
              <Input
                id="setup-password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="setup-confirm">Confirmar senha</Label>
              <Input
                id="setup-confirm"
                type="password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              <ShieldCheck className="mr-2 size-4 text-emerald-500" />
              {submitting
                ? "Criando administrador..."
                : "Criar conta de administrador"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
