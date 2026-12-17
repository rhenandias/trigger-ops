import { useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  Archive,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from '@/components/ui/attachment'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { toastError, toastSuccess } from '@/components/ui/toast'
import { api, type AttachmentItem } from '@/lib/api'
import { cn } from '@/lib/utils'

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function renderAttachmentIcon(ext?: string, mimeType?: string) {
  const e = (ext || '').toLowerCase()
  const m = (mimeType || '').toLowerCase()
  if (m.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(e)) {
    return <ImageIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
  }
  if (['.csv', '.tsv', '.xlsx', '.xls'].includes(e)) {
    return <FileSpreadsheet className="size-4 text-green-600 dark:text-green-400" />
  }
  if (['.zip', '.tar', '.gz'].includes(e)) {
    return <Archive className="size-4 text-amber-600 dark:text-amber-400" />
  }
  if (['.json', '.jsonl', '.sql', '.yaml', '.yml', '.xml', '.html'].includes(e)) {
    return <FileCode2 className="size-4 text-sky-600 dark:text-sky-400" />
  }
  if (e === '.pdf') {
    return <FileText className="size-4 text-rose-600 dark:text-rose-400" />
  }
  return <FileText className="size-4 text-violet-600 dark:text-violet-400" />
}

interface AttachmentsUploaderProps {
  attachments: AttachmentItem[]
  onChange: (next: AttachmentItem[]) => void
  scope: 'AUTOMATION' | 'EXECUTION'
  disabled?: boolean
  deleteFromServerOnRemove?: boolean
  compact?: boolean
  framed?: boolean
  label?: string
  description?: string
}

export function AttachmentsUploader({
  attachments,
  onChange,
  scope,
  disabled = false,
  deleteFromServerOnRemove = false,
  compact = false,
  framed = true,
  label = 'Arquivos anexos',
  description,
}: AttachmentsUploaderProps) {
  const inputId = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [uploadingFiles, setUploadingFiles] = useState<string[]>([])
  const [isDragging, setIsDragging] = useState(false)

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList)
    if (files.length === 0 || disabled) return

    setUploadingFiles((prev) => [...prev, ...files.map((f) => f.name)])
    const uploaded: AttachmentItem[] = []

    for (const file of files) {
      try {
        const saved = await api.uploadAttachment(file, scope)
        uploaded.push(saved)
      } catch (err) {
        toastError(
          err instanceof Error
            ? err.message
            : `Falha ao enviar o arquivo "${file.name}".`,
        )
      } finally {
        setUploadingFiles((prev) => {
          const idx = prev.indexOf(file.name)
          if (idx === -1) return prev
          const copy = [...prev]
          copy.splice(idx, 1)
          return copy
        })
      }
    }

    if (uploaded.length > 0) {
      const existingIds = new Set(attachments.map((a) => a.id))
      const merged = [
        ...attachments,
        ...uploaded.filter((item) => !existingIds.has(item.id)),
      ]
      onChange(merged)
      toastSuccess(
        uploaded.length === 1
          ? `Anexo "${uploaded[0].filename}" enviado.`
          : `${uploaded.length} anexos enviados com sucesso.`,
      )
    }
  }

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      void handleFiles(files)
    }
    e.target.value = ''
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    if (disabled) return
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFiles(e.dataTransfer.files)
    }
  }

  const handleRemove = async (target: AttachmentItem) => {
    onChange(attachments.filter((item) => item.id !== target.id))
    if (deleteFromServerOnRemove) {
      await api.deleteAttachment(target.id).catch(() => undefined)
    }
  }

  const isUploading = uploadingFiles.length > 0

  return (
    <div className={cn('space-y-2.5', framed && 'rounded-md border p-3')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <Label htmlFor={inputId}>{label}</Label>
            {attachments.length > 0 && (
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                {attachments.length}
              </Badge>
            )}
          </div>
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>

        {!disabled && (
          <div>
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              multiple
              onChange={handleInputChange}
              disabled={disabled || isUploading}
              className="sr-only"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Upload className="mr-1.5 size-3.5" />
              )}
              Anexar arquivos
            </Button>
          </div>
        )}
      </div>

      <div
        onDragOver={(e) => {
          if (disabled) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'rounded-md border transition-colors',
          attachments.length === 0 && !isUploading
            ? 'border-dashed bg-background/50 p-3 text-center'
            : 'bg-background/50 p-2.5',
          isDragging && 'border-primary bg-primary/5 ring-2 ring-primary/20',
        )}
      >
        {attachments.length === 0 && !isUploading ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              {disabled
                ? 'Nenhum arquivo anexado.'
                : compact
                  ? 'Arraste arquivos aqui ou clique em "Anexar arquivos".'
                  : 'Nenhum arquivo anexado. Arraste arquivos para cá ou clique em "Anexar arquivos" (PDF, Excel, Word, CSV, imagens, JSON, Markdown...).'}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {attachments.map((att) => (
              <Attachment
                key={att.id}
                size="sm"
                className="w-full sm:w-auto sm:max-w-xs"
              >
                <AttachmentMedia>
                  {renderAttachmentIcon(att.extension, att.mimeType)}
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle title={att.filename}>
                    {att.filename}
                  </AttachmentTitle>
                  <AttachmentDescription>
                    {formatFileSize(att.sizeBytes)} · {att.extension || att.mimeType}
                    {!att.storedInContainer && ' · Indisponível'}
                  </AttachmentDescription>
                </AttachmentContent>
                <AttachmentActions className="pr-1.5">
                  {att.storedInContainer && (
                    <AttachmentAction
                      render={
                        <a
                          href={api.getAttachmentDownloadUrl(att.id)}
                          download={att.filename}
                          title={`Baixar ${att.filename}`}
                          aria-label={`Baixar ${att.filename}`}
                        />
                      }
                    >
                      <Download className="size-3.5" />
                    </AttachmentAction>
                  )}
                  {!disabled && (
                    <AttachmentAction
                      type="button"
                      onClick={() => void handleRemove(att)}
                      className="text-destructive hover:text-destructive"
                      title={`Remover ${att.filename}`}
                      aria-label={`Remover ${att.filename}`}
                    >
                      <Trash2 className="size-3.5" />
                    </AttachmentAction>
                  )}
                </AttachmentActions>
              </Attachment>
            ))}

            {uploadingFiles.map((fname, idx) => (
              <Attachment
                key={`uploading-${fname}-${idx}`}
                size="sm"
                state="uploading"
                className="w-full sm:w-auto sm:max-w-xs"
              >
                <AttachmentMedia>
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>{fname}</AttachmentTitle>
                  <AttachmentDescription>Enviando arquivo...</AttachmentDescription>
                </AttachmentContent>
              </Attachment>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
