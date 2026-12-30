import * as path from 'path';

export interface ArtifactExtensionRule {
  ext: string;
  label: string;
  mimeType: string;
  isBinary: boolean;
  enabled: boolean;
  isDefault?: boolean;
}

export interface ArtifactSettingsConfig {
  maxFileSizeMb: number;
  extensions: ArtifactExtensionRule[];
  isCustom: boolean;
  updatedAt: Date | null;
}

export const ARTIFACTS_CONFIG_SETTING_KEY = 'artifacts.config';
export const DEFAULT_MAX_ARTIFACT_SIZE_MB = 25;

export const DEFAULT_ARTIFACT_EXTENSIONS: ArtifactExtensionRule[] = [
  {
    ext: '.md',
    label: 'Documento Markdown',
    mimeType: 'text/markdown',
    isBinary: false,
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
    ext: '.sql',
    label: 'Script / Consulta SQL',
    mimeType: 'application/sql',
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
    ext: '.yaml',
    label: 'Configuração YAML',
    mimeType: 'application/yaml',
    isBinary: false,
    enabled: false,
    isDefault: true,
  },
  {
    ext: '.yml',
    label: 'Configuração YML',
    mimeType: 'application/yaml',
    isBinary: false,
    enabled: false,
    isDefault: true,
  },
  {
    ext: '.xml',
    label: 'Documento XML',
    mimeType: 'application/xml',
    isBinary: false,
    enabled: false,
    isDefault: true,
  },
  {
    ext: '.log',
    label: 'Arquivo de Log',
    mimeType: 'text/plain',
    isBinary: false,
    enabled: false,
    isDefault: true,
  },
  {
    ext: '.xlsx',
    label: 'Planilha Excel (XLSX)',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    isBinary: true,
    enabled: false,
    isDefault: true,
  },
  {
    ext: '.pdf',
    label: 'Documento PDF',
    mimeType: 'application/pdf',
    isBinary: true,
    enabled: false,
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
    ext: '.svg',
    label: 'Gráfico Vetorial SVG',
    mimeType: 'image/svg+xml',
    isBinary: false,
    enabled: true,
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

const KNOWN_EXTENSION_HINTS: Record<
  string,
  { label: string; mimeType: string; isBinary: boolean }
> = {
  ...Object.fromEntries(
    DEFAULT_ARTIFACT_EXTENSIONS.map((item) => [
      item.ext,
      { label: item.label, mimeType: item.mimeType, isBinary: item.isBinary },
    ]),
  ),
  '.html': { label: 'Documento HTML', mimeType: 'text/html', isBinary: false },
  '.svg': { label: 'Gráfico Vetorial SVG', mimeType: 'image/svg+xml', isBinary: false },
  '.jpg': { label: 'Imagem JPEG', mimeType: 'image/jpeg', isBinary: true },
  '.jpeg': { label: 'Imagem JPEG', mimeType: 'image/jpeg', isBinary: true },
  '.webp': { label: 'Imagem WebP', mimeType: 'image/webp', isBinary: true },
  '.parquet': { label: 'Dados Apache Parquet', mimeType: 'application/vnd.apache.parquet', isBinary: true },
  '.gz': { label: 'Arquivo Gzip', mimeType: 'application/gzip', isBinary: true },
  '.tar': { label: 'Arquivo TAR', mimeType: 'application/x-tar', isBinary: true },
  '.docx': {
    label: 'Documento Word (DOCX)',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    isBinary: true,
  },
};

export function normalizeExtension(rawExt: string): string {
  const cleaned = rawExt.trim().toLowerCase();
  if (!cleaned) return '';
  return cleaned.startsWith('.') ? cleaned : `.${cleaned}`;
}

export function inferExtensionDefaults(rawExt: string): {
  ext: string;
  label: string;
  mimeType: string;
  isBinary: boolean;
} {
  const ext = normalizeExtension(rawExt);
  const known = KNOWN_EXTENSION_HINTS[ext];
  if (known) {
    return { ext, ...known };
  }
  const upper = ext.replace(/^\./, '').toUpperCase();
  return {
    ext,
    label: `Arquivo ${upper}`,
    mimeType: 'text/plain',
    isBinary: false,
  };
}

export function resolveArtifactExtensionFromFilename(
  filename: string,
  rules: ArtifactExtensionRule[],
): ArtifactExtensionRule | null {
  const lower = filename.trim().toLowerCase();
  // Ordena por tamanho decrescente de extensão (ex.: .tar.gz antes de .gz)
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
