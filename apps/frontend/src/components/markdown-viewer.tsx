import { Fragment, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface MarkdownViewerProps {
  content: string
  className?: string
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  // Ordem: código inline, imagens, links, negrito+itálico, negrito, itálico
  const pattern =
    /(`[^`\n]+`)|(!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/api\/[^\s)]+)(?:\s+"([^"]*)")?\))|(\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/api\/[^\s)]+|mailto:[^\s)]+)\))|(\*\*\*([^*\n]+)\*\*\*)|(\*\*([^*\n]+)\*\*|__([^_\n]+)__)|(\*([^*\n]+)\*)/g

  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }

    if (match[1]) {
      const code = match[1].slice(1, -1)
      nodes.push(
        <code
          key={key++}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
        >
          {code}
        </code>,
      )
    } else if (match[2]) {
      const alt = match[3] || ''
      const src = match[4]
      const title = match[5] || undefined
      nodes.push(
        <img
          key={key++}
          src={src}
          alt={alt}
          title={title}
          loading="lazy"
          className="my-2 inline-block max-h-[460px] max-w-full rounded-lg border bg-background object-contain"
        />,
      )
    } else if (match[6]) {
      nodes.push(
        <a
          key={key++}
          href={match[8]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline underline-offset-4 hover:opacity-80"
        >
          {match[7]}
        </a>,
      )
    } else if (match[9]) {
      nodes.push(
        <strong key={key++} className="font-semibold italic">
          {renderInline(match[10])}
        </strong>,
      )
    } else if (match[11]) {
      const boldText = match[12] ?? match[13] ?? ''
      nodes.push(
        <strong key={key++} className="font-semibold text-foreground">
          {renderInline(boldText)}
        </strong>,
      )
    } else if (match[14]) {
      nodes.push(
        <em key={key++} className="italic">
          {renderInline(match[15])}
        </em>,
      )
    }

    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('-')) return false
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed)
}

export function MarkdownViewer({ content, className }: MarkdownViewerProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let blockKey = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // Linha vazia
    if (!trimmed) {
      i++
      continue
    }

    // Bloco de código ```
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++ // consome fechamento ```
      blocks.push(
        <div
          key={blockKey++}
          className="my-3 overflow-hidden rounded-lg border bg-zinc-950 text-zinc-100"
        >
          {lang && (
            <div className="border-b border-zinc-800 bg-zinc-900/80 px-3 py-1 font-mono text-[11px] text-zinc-400">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>,
      )
      continue
    }

    // Divisor horizontal --- / *** / ___
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={blockKey++} className="my-4 border-border" />)
      i++
      continue
    }

    // Imagem em bloco isolado ![alt](url "legenda opcional")
    const blockImgMatch = trimmed.match(
      /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/api\/[^\s)]+)(?:\s+"([^"]*)")?\)$/,
    )
    if (blockImgMatch) {
      const alt = blockImgMatch[1] || ''
      const src = blockImgMatch[2]
      const caption = blockImgMatch[3] || alt
      blocks.push(
        <figure
          key={blockKey++}
          className="my-4 flex flex-col items-center justify-center gap-2 rounded-lg border bg-muted/20 p-3"
        >
          <img
            src={src}
            alt={alt}
            loading="lazy"
            className="max-h-[480px] max-w-full rounded-md bg-background object-contain"
          />
          {caption && (
            <figcaption className="text-center text-xs text-muted-foreground">
              {caption}
            </figcaption>
          )}
        </figure>,
      )
      i++
      continue
    }

    // Títulos # a ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const text = headingMatch[2]
      const headingStyles: Record<number, string> = {
        1: 'mt-5 mb-2.5 text-xl font-bold tracking-tight border-b pb-1.5',
        2: 'mt-5 mb-2 text-lg font-semibold tracking-tight border-b pb-1',
        3: 'mt-4 mb-1.5 text-base font-semibold tracking-tight',
        4: 'mt-4 mb-1.5 text-sm font-semibold text-foreground',
        5: 'mt-3 mb-1 text-sm font-medium text-foreground',
        6: 'mt-3 mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground',
      }
      const cls = headingStyles[level] || headingStyles[4]
      blocks.push(
        <div key={blockKey++} className={cls} role="heading" aria-level={level}>
          {renderInline(text)}
        </div>,
      )
      i++
      continue
    }

    // Tabela GFM
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line)
      i += 2 // pula header e separador
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={blockKey++} className="my-3 overflow-x-auto rounded-lg border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/60">
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="px-3 py-2 text-left text-xs font-semibold text-foreground"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b last:border-0 odd:bg-background even:bg-muted/20">
                  {headers.map((_h, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top text-xs text-foreground/90">
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Blockquote >
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push(
        <blockquote
          key={blockKey++}
          className="my-3 border-l-2 border-primary/50 bg-muted/30 py-1.5 pl-3.5 pr-2 text-sm text-muted-foreground"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className="leading-relaxed">
              {renderInline(ql)}
            </p>
          ))}
        </blockquote>,
      )
      continue
    }

    // Lista não ordenada (- , * , + )
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: Array<{ indent: number; text: string }> = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*+]\s+(.*)$/)
        if (m) {
          items.push({ indent: Math.floor(m[1].length / 2), text: m[2] })
        }
        i++
      }
      blocks.push(
        <ul key={blockKey++} className="my-2 space-y-1.5 pl-5 list-disc">
          {items.map((item, idx) => (
            <li
              key={idx}
              style={item.indent > 0 ? { marginLeft: `${item.indent * 16}px` } : undefined}
              className="text-sm leading-relaxed text-foreground/90"
            >
              {renderInline(item.text)}
            </li>
          ))}
        </ul>,
      )
      continue
    }

    // Lista ordenada (1. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*\d+\.\s+(.*)$/)
        if (m) items.push(m[1])
        i++
      }
      blocks.push(
        <ol key={blockKey++} className="my-2 space-y-1.5 pl-5 list-decimal">
          {items.map((text, idx) => (
            <li key={idx} className="text-sm leading-relaxed text-foreground/90">
              {renderInline(text)}
            </li>
          ))}
        </ol>,
      )
      continue
    }

    // Parágrafo comum (agrupa linhas consecutivas que não iniciam outro bloco)
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/api\/[^\s)]+)(?:\s+"([^"]*)")?\)$/.test(
        lines[i].trim(),
      ) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(
        lines[i].includes('|') &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i])
      i++
    }

    blocks.push(
      <p key={blockKey++} className="my-2 text-sm leading-relaxed text-foreground/90">
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl)}
          </Fragment>
        ))}
      </p>,
    )
  }

  return <div className={cn('space-y-1 break-words', className)}>{blocks}</div>
}
