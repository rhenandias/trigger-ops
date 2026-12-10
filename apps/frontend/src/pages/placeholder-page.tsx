import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

interface PlaceholderPageProps {
  title: string
  description: string
  phase: string
}

export function PlaceholderPage({ title, description, phase }: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">{title}</CardTitle>
            <Badge variant="secondary">{phase}</Badge>
          </div>
          <CardDescription>
            Este módulo já possui suas entidades provisionadas no PostgreSQL e será ativado na próxima fase do roadmap.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Consulte os documentos em <code>docs/</code> para acompanhar o detalhamento técnico desta entrega.
        </CardContent>
      </Card>
    </div>
  )
}
