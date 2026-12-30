import { useMemo, useState } from 'react'
import {
  Code2,
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Info,
  Search,
  Table as TableIcon,
} from 'lucide-react'
import { MarkdownViewer } from '@/components/markdown-viewer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const MAX_PREVIEW_TABLE_ROWS = 150

export function formatArtifactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getArtifactExtension(filename: string, explicitExt?: string): string {
  if (explicitExt && explicitExt.startsWith('.')) return explicitExt.toLowerCase()
  const idx = filename.lastIndexOf('.')
  if (idx === -1) return '.md'
  return filename.slice(idx).toLowerCase()
}

export function triggerArtifactDownload(downloadUrl: string, filename: string) {
  const sep = downloadUrl.includes('?') ? '&' : '?'
  const finalUrl = downloadUrl.includes('download=')
    ? downloadUrl
    : `${downloadUrl}${sep}download=1`
  const a = document.createElement('a')
  a.href = finalUrl
  a.download = filename
  a.rel = 'noopener noreferrer'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

export function ArtifactFormatIcon({
  filename,
  extension,
  className = 'size-4 shrink-0',
}: {
  filename: string
  extension?: string
  className?: string
}) {
  const ext = getArtifactExtension(filename, extension)
  if (ext === '.csv' || ext === '.tsv' || ext === '.xlsx') {
    return (
      <FileSpreadsheet
        className={`${className} text-emerald-600 dark:text-emerald-400`}
        aria-hidden="true"
      />
    )
  }
  if (ext === '.json' || ext === '.jsonl') {
    return (
      <FileJson
        className={`${className} text-amber-600 dark:text-amber-400`}
        aria-hidden="true"
      />
    )
  }
  if (
    ext === '.sql' ||
    ext === '.yaml' ||
    ext === '.yml' ||
    ext === '.xml' ||
    ext === '.html'
  ) {
    return (
      <FileCode2
        className={`${className} text-sky-600 dark:text-sky-400`}
        aria-hidden="true"
      />
    )
  }
  if (
    ext === '.png' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.webp' ||
    ext === '.svg'
  ) {
    return (
      <FileImage
        className={`${className} text-pink-600 dark:text-pink-400`}
        aria-hidden="true"
      />
    )
  }
  if (ext === '.zip' || ext === '.gz' || ext === '.tar') {
    return (
      <FileArchive
        className={`${className} text-orange-600 dark:text-orange-400`}
        aria-hidden="true"
      />
    )
  }
  if (ext === '.md') {
    return (
      <FileText
        className={`${className} text-fuchsia-600 dark:text-fuchsia-400`}
        aria-hidden="true"
      />
    )
  }
  return (
    <FileText
      className={`${className} text-slate-600 dark:text-slate-400`}
      aria-hidden="true"
    />
  )
}

function detectDelimiter(sample: string, ext: string): string {
  if (ext === '.tsv') return '\t'
  const firstLine = sample.split(/\r?\n/).find((l) => l.trim().length > 0) || ''
  let inQuotes = false
  let commas = 0
  let semicolons = 0
  let tabs = 0
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i]
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (!inQuotes) {
      if (ch === ',') commas += 1
      else if (ch === ';') semicolons += 1
      else if (ch === '\t') tabs += 1
    }
  }
  if (tabs > commas && tabs >= semicolons) return '\t'
  if (semicolons > commas) return ';'
  return ','
}

function parseDelimitedText(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  const cleaned = text.startsWith('\uFEFF') ? text.slice(1) : text

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]

    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1
      row.push(field)
      field = ''
      if (row.length > 1 || (row.length === 1 && row[0] !== '')) {
        rows.push(row)
      }
      row = []
    } else if (ch === '\n') {
      row.push(field)
      field = ''
      if (row.length > 1 || (row.length === 1 && row[0] !== '')) {
        rows.push(row)
      }
      row = []
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    if (row.length > 1 || (row.length === 1 && row[0] !== '')) {
      rows.push(row)
    }
  }

  return rows
}

export interface ArtifactContentViewerProps {
  filename: string
  extension?: string
  mimeType?: string
  content: string
  contentTruncated?: boolean
  isBinary?: boolean
  sizeBytes: number
  downloadUrl: string
  compact?: boolean
}

export function ArtifactContentViewer({
  filename,
  extension,
  mimeType,
  content,
  contentTruncated = false,
  isBinary = false,
  sizeBytes,
  downloadUrl,
  compact = false,
}: ArtifactContentViewerProps) {
  const ext = getArtifactExtension(filename, extension)
  const [rawMode, setRawMode] = useState(false)
  const [tableFilter, setTableFilter] = useState('')

  const isTabular = !isBinary && (ext === '.csv' || ext === '.tsv')
  const isImage =
    (isBinary || ext === '.svg') &&
    (Boolean(mimeType?.startsWith('image/')) ||
      ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext))

  const parsedTable = useMemo(() => {
    if (!isTabular || !content) return null
    const delimiter = detectDelimiter(content, ext)
    const allRows = parseDelimitedText(content, delimiter)
    if (allRows.length === 0) return { headers: [] as string[], rows: [] as string[][] }
    const [headers, ...dataRows] = allRows
    return { headers, rows: dataRows }
  }, [isTabular, content, ext])

  const filteredTableRows = useMemo(() => {
    if (!parsedTable) return []
    const q = tableFilter.trim().toLowerCase()
    if (!q) return parsedTable.rows
    return parsedTable.rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)))
  }, [parsedTable, tableFilter])

  const formattedJson = useMemo(() => {
    if (isBinary || ext !== '.json' || contentTruncated || !content) return null
    try {
      return JSON.stringify(JSON.parse(content), null, 2)
    } catch {
      return null
    }
  }, [isBinary, ext, contentTruncated, content])

  if (isImage) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border bg-muted/20 p-4">
        <img
          src={downloadUrl}
          alt={filename}
          className="max-h-[460px] max-w-full rounded-md border bg-background object-contain"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => triggerArtifactDownload(downloadUrl, filename)}
        >
          <Download className="mr-1.5 size-3.5" />
          Baixar {filename} ({formatArtifactBytes(sizeBytes)})
        </Button>
      </div>
    )
  }

  if (isBinary) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-muted/20 px-6 py-10 text-center">
        <ArtifactFormatIcon filename={filename} extension={ext} className="size-10" />
        <div className="space-y-1">
          <p className="text-sm font-semibold">{filename}</p>
          <p className="text-xs text-muted-foreground">
            Arquivo binário ({ext.toUpperCase().replace(/^\./, '')} ·{' '}
            {formatArtifactBytes(sizeBytes)}) pronto para download direto.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => triggerArtifactDownload(downloadUrl, filename)}
        >
          <Download className="mr-1.5 size-4" />
          Baixar {ext}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {contentTruncated && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
          <span className="flex items-center gap-1.5">
            <Info className="size-3.5 shrink-0" aria-hidden="true" />
            Pré-visualizando os primeiros 256 KB de {formatArtifactBytes(sizeBytes)}. Baixe o
            arquivo para acessar o conteúdo integral.
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => triggerArtifactDownload(downloadUrl, filename)}
          >
            <Download className="mr-1 size-3" />
            Baixar completo
          </Button>
        </div>
      )}

      {ext === '.md' ? (
        <MarkdownViewer content={content} />
      ) : isTabular && parsedTable ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary" className="font-mono text-[11px]">
                {parsedTable.rows.length} registro(s){contentTruncated ? '+' : ''} ×{' '}
                {parsedTable.headers.length} coluna(s)
              </Badge>
              {filteredTableRows.length > MAX_PREVIEW_TABLE_ROWS && !rawMode && (
                <span>
                  Exibindo as primeiras {MAX_PREVIEW_TABLE_ROWS} linhas na tabela
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!rawMode && parsedTable.rows.length > 5 && (
                <search className="relative w-52">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={tableFilter}
                    onChange={(e) => setTableFilter(e.target.value)}
                    placeholder="Filtrar linhas..."
                    aria-label={`Filtrar linhas de ${filename}`}
                    className="h-7 pl-8 text-xs"
                  />
                </search>
              )}
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setRawMode((prev) => !prev)}
              >
                {rawMode ? (
                  <>
                    <TableIcon className="mr-1 size-3" />
                    Ver tabela
                  </>
                ) : (
                  <>
                    <Code2 className="mr-1 size-3" />
                    Texto bruto
                  </>
                )}
              </Button>
            </div>
          </div>

          {rawMode ? (
            <pre
              tabIndex={0}
              className={`overflow-auto rounded-lg border bg-muted/40 p-4 font-mono text-xs leading-relaxed ${
                compact ? 'max-h-[340px]' : 'max-h-[520px]'
              }`}
            >
              {content}
            </pre>
          ) : parsedTable.headers.length === 0 ? (
            <div className="rounded-lg border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
              Arquivo tabular sem linhas de dados.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label={`Tabela de dados do arquivo ${filename}`}
              className={`overflow-auto rounded-lg border bg-background ${
                compact ? 'max-h-[340px]' : 'max-h-[520px]'
              }`}
            >
              <table className="w-full border-separate border-spacing-0 text-left text-xs">
                <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
                  <tr>
                    <th
                      scope="col"
                      className="w-10 border-b border-r bg-muted/95 px-2.5 py-2 text-right font-mono text-[11px] font-medium text-muted-foreground"
                    >
                      #
                    </th>
                    {parsedTable.headers.map((col, idx) => (
                      <th
                        key={`${col}-${idx}`}
                        scope="col"
                        className="whitespace-nowrap border-b px-3 py-2 font-semibold text-foreground"
                      >
                        {col || `col_${idx + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredTableRows.slice(0, MAX_PREVIEW_TABLE_ROWS).map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="transition-colors odd:bg-background even:bg-muted/20 hover:bg-accent/40"
                    >
                      <td className="border-b border-r px-2.5 py-1.5 text-right font-mono text-[10px] text-muted-foreground">
                        {rIdx + 1}
                      </td>
                      {parsedTable.headers.map((_, cIdx) => {
                        const cellVal = row[cIdx] ?? ''
                        return (
                          <td
                            key={cIdx}
                            title={cellVal.length > 48 ? cellVal : undefined}
                            className="max-w-xs truncate whitespace-nowrap border-b px-3 py-1.5 font-mono text-xs"
                          >
                            {cellVal}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                  {filteredTableRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={parsedTable.headers.length + 1}
                        className="px-4 py-6 text-center text-muted-foreground"
                      >
                        Nenhuma linha corresponde ao filtro &quot;{tableFilter}&quot;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <pre
          tabIndex={0}
          className={`overflow-auto rounded-lg border bg-muted/40 p-4 font-mono text-xs leading-relaxed ${
            compact ? 'max-h-[340px]' : 'max-h-[540px]'
          }`}
        >
          {formattedJson ?? content}
        </pre>
      )}
    </div>
  )
}
