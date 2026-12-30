import * as path from 'path';
import {
  inferExtensionDefaults,
  normalizeExtension,
} from '../artifacts/artifact-formats.util';

export interface AttachmentExtensionRule {
  ext: string;
  label: string;
  mimeType: string;
  isBinary: boolean;
  enabled: boolean;
  isDefault?: boolean;
}

export interface AttachmentSettingsConfig {
  maxFileSizeMb: number;
  persistExecutionAttachments: boolean;
  extensions: AttachmentExtensionRule[];
  isCustom: boolean;
  updatedAt: Date | null;
}

export const ATTACHMENTS_CONFIG_SETTING_KEY = 'attachments.config';
export const DEFAULT_MAX_ATTACHMENT_SIZE_MB = 25;
export const DEFAULT_PERSIST_EXECUTION_ATTACHMENTS = true;
export const MAX_ATTACHMENTS_PER_EXECUTION = 20;

export const DEFAULT_ATTACHMENT_EXTENSIONS: AttachmentExtensionRule[] = [
  {
    ext: '.pdf',
    label: 'Documento PDF',
    mimeType: 'application/pdf',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.xlsx',
    label: 'Planilha Excel (XLSX)',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.docx',
    label: 'Documento Word (DOCX)',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.csv',
    label: 'Tabela CSV',
    mimeType: 'text/csv',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.tsv',
    label: 'Tabela TSV',
    mimeType: 'text/tab-separated-values',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.md',
    label: 'Documento Markdown',
    mimeType: 'text/markdown',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.txt',
    label: 'Texto Puro',
    mimeType: 'text/plain',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.json',
    label: 'Dados JSON',
    mimeType: 'application/json',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.jsonl',
    label: 'JSON Lines (NDJSON)',
    mimeType: 'application/x-ndjson',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.yaml',
    label: 'Configuração YAML',
    mimeType: 'application/yaml',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.yml',
    label: 'Configuração YML',
    mimeType: 'application/yaml',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.xml',
    label: 'Documento XML',
    mimeType: 'application/xml',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.sql',
    label: 'Script / Consulta SQL',
    mimeType: 'application/sql',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.log',
    label: 'Arquivo de Log',
    mimeType: 'text/plain',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.py',
    label: 'Script Python',
    mimeType: 'text/x-python',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.sh',
    label: 'Script Shell (Bash)',
    mimeType: 'text/x-shellscript',
    isBinary: false,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.png',
    label: 'Imagem PNG',
    mimeType: 'image/png',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.jpg',
    label: 'Imagem JPEG',
    mimeType: 'image/jpeg',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.jpeg',
    label: 'Imagem JPEG',
    mimeType: 'image/jpeg',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.webp',
    label: 'Imagem WebP',
    mimeType: 'image/webp',
    isBinary: true,
    enabled: true,
    isDefault: true,
  },
  {
    ext: '.html',
    label: 'Documento HTML',
    mimeType: 'text/html',
    isBinary: false,
    enabled: false,
    isDefault: true,
  },
  {
    ext: '.zip',
    label: 'Arquivo Compactado ZIP',
    mimeType: 'application/zip',
    isBinary: true,
    enabled: false,
    isDefault: true,
  },
];

export function inferAttachmentExtensionDefaults(rawExt: string): {
  ext: string;
  label: string;
  mimeType: string;
  isBinary: boolean;
} {
  const ext = normalizeExtension(rawExt);
  const inDefaults = DEFAULT_ATTACHMENT_EXTENSIONS.find((item) => item.ext === ext);
  if (inDefaults) {
    return {
      ext: inDefaults.ext,
      label: inDefaults.label,
      mimeType: inDefaults.mimeType,
      isBinary: inDefaults.isBinary,
    };
  }
  if (ext === '.gif') {
    return { ext: '.gif', label: 'Imagem GIF', mimeType: 'image/gif', isBinary: true };
  }
  return inferExtensionDefaults(ext);
}

export function resolveAttachmentExtensionFromFilename(
  filename: string,
  rules: AttachmentExtensionRule[],
): AttachmentExtensionRule | null {
  const lower = filename.trim().toLowerCase();
  const sorted = [...rules].sort((a, b) => b.ext.length - a.ext.length);
  for (const rule of sorted) {
    if (lower.endsWith(rule.ext.toLowerCase())) {
      return rule;
    }
  }
  const ext = path.extname(lower);
  if (!ext) return null;
  return rules.find((r) => r.ext.toLowerCase() === ext) ?? null;
}

export function decodeMultipartFilename(rawName: string): string {
  const base = path.basename((rawName || '').trim() || 'anexo');
  // Busboy/Multer decodifica cabeçalhos Content-Disposition sem filename* como latin1
  if (/[\u0080-\u00ff]/.test(base)) {
    try {
      const candidate = Buffer.from(base, 'latin1').toString('utf8');
      if (!candidate.includes('\ufffd')) {
        return candidate.slice(0, 240);
      }
    } catch {
      // mantém original
    }
  }
  return base.slice(0, 240);
}

export function sanitizeAttachmentDiskFilename(filename: string): string {
  const cleaned = path
    .basename(filename)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'anexo').slice(0, 160);
}

export function isImageMimeOrExt(mimeType: string, ext: string): boolean {
  const m = (mimeType || '').toLowerCase();
  const e = (ext || '').toLowerCase();
  return (
    m.startsWith('image/') && !m.includes('svg') ||
    ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(e)
  );
}

export function isPdfMimeOrExt(mimeType: string, ext: string): boolean {
  return (
    (mimeType || '').toLowerCase() === 'application/pdf' ||
    (ext || '').toLowerCase() === '.pdf'
  );
}

export function isOfficeExtractableExt(ext: string): boolean {
  const e = (ext || '').toLowerCase();
  return e === '.xlsx' || e === '.docx';
}
