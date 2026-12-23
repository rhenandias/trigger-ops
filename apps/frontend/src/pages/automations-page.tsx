import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  CheckCheck,
  Clock,
  Copy,
  Eye,
  FileCode2,
  FileText,
  Globe,
  Info,
  KeyRound,
  Loader2,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Trash2,
  Webhook,
} from "lucide-react";
import { AttachmentsUploader } from "@/components/attachments-uploader";
import { CategoryCombobox } from "@/components/category-combobox";
import {
  FALLBACK_WEBHOOK_FILTER_PRESETS,
  WebhookFilterPresetCombobox,
} from "@/components/webhook-filter-preset-combobox";
import { CronScheduleBuilder } from "@/components/cron-schedule-builder";
import { BashScriptEditor } from "@/components/bash-script-editor";
import { BulkDeleteActionsMenu } from "@/components/bulk-actions-menu";
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from "@/components/data-list-toolbar";
import { hasActiveFilters } from "@/lib/list-filters";
import { LoadingState } from "@/components/loading-state";
import { TablePaginationBar } from "@/components/table-pagination-bar";
import {
  PromptContextPanel,
  PromptContextToggleButton,
} from "@/components/prompt-context-panel";
import { toastError, toastSuccess } from "@/components/ui/toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ViewModeToggle, useViewMode } from "@/components/view-mode-toggle";
import { useAuth } from "@/contexts/auth-context";
import { usePersistedListFilters } from "@/contexts/list-state-context";
import { useRowSelection } from "@/hooks/use-row-selection";
import { isApiDriver } from "@/lib/ai-provider-catalog";
import {
  api,
  getCredentialEnvKeys,
  type AttachmentItem,
  type AutomationItem,
  type AiProviderItem,
  type CodeRepositoryItem,
  type CredentialItem,
  type CredentialType,
  type ExecutionMode,
  type NotificationChannelItem,
  type RepositoryAccessMode,
  type RepositoryPermission,
  type WebhookFilterPresetItem,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const CREDENTIAL_CATEGORY_LABELS: Record<CredentialType, string> = {
  SSH: "Servidor SSH",
  POSTGRESQL: "PostgreSQL",
  AWS_CLI: "AWS CLI",
  SUPABASE_CLI: "Supabase CLI",
  GITHUB_CLI: "GitHub CLI",
  UPTIME_KUMA: "Uptime Kuma",
  PORTAINER: "Portainer",
  N8N: "n8n",
  DATADOG: "Datadog",
  GRAFANA: "Grafana",
  CUSTOM_ENV: "Variáveis Customizadas (ENV)",
};

const MODE_LABELS: Record<ExecutionMode, string> = {
  AI_PROMPT: "Prompt de IA",
  SCRIPT_ONLY: "Script Bash Puro",
  HYBRID_SCRIPT_THEN_AI: "Híbrido (Legado)",
};

const EFFORT_LABELS: Record<string, string> = {
  default: "Padrão do provedor",
  low: "Baixo (low)",
  medium: "Médio (medium)",
  high: "Alto (high)",
  xhigh: "Muito Alto (xhigh)",
  max: "Máximo (max)",
};

const DEFAULT_CATEGORIES = [
  "Infraestrutura",
  "Observabilidade",
  "CI/CD",
  "Segurança",
  "Banco de Dados",
  "Geral",
];

type RequiredFieldKey = "name" | "slug" | "aiProviderId" | "webhookSlug";

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function generateUuidV4(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const field = Object.assign(document.createElement("textarea"), {
      value: text,
    });
    field.setAttribute("readonly", "");
    field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
    document.body.append(field);
    field.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }
}

export function AutomationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canEdit = user?.role === "ADMIN" || user?.role === "OPERATOR";

  const [cards, setCards] = useState<AutomationItem[]>([]);
  const [totalCards, setTotalCards] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [serverCategories, setServerCategories] = useState<string[]>([]);
  const [viewMode, setViewMode] = useViewMode("automations", "table");
  const [providers, setProviders] = useState<AiProviderItem[]>([]);
  const [credentials, setCredentials] = useState<CredentialItem[]>([]);
  const [channels, setChannels] = useState<NotificationChannelItem[]>([]);
  const [codeRepos, setCodeRepos] = useState<CodeRepositoryItem[]>([]);
  const [webhookFilterPresets, setWebhookFilterPresets] = useState<
    WebhookFilterPresetItem[]
  >(FALLBACK_WEBHOOK_FILTER_PRESETS);
  const [loading, setLoading] = useState(true);
  const {
    search: listSearch,
    setSearch: setListSearch,
    filterValues: listFilters,
    setFilterValues: setListFilters,
    page,
    setPage,
    perPage,
    setPerPage,
    buildDetailNavState,
  } = usePersistedListFilters("automations");

  // Modal Criar / Editar / Visualizar
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<
    "general" | "code" | "provider" | "resources" | "triggers"
  >("general");
  const [editing, setEditing] = useState<AutomationItem | null>(null);
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Infraestrutura");
  const [description, setDescription] = useState("");
  const [executionMode, setExecutionMode] =
    useState<ExecutionMode>("AI_PROMPT");
  const [scriptContent, setScriptContent] = useState("");
  const [promptTemplate, setPromptTemplate] = useState("");
  const [timeoutSec, setTimeoutSec] = useState("300");
  const [aiProviderId, setAiProviderId] = useState<string>("none");
  const [aiModel, setAiModel] = useState("default");
  const [aiEffort, setAiEffort] = useState("default");
  const [selectedCredIds, setSelectedCredIds] = useState<string[]>([]);
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [repositoryAccessMode, setRepositoryAccessMode] =
    useState<RepositoryAccessMode>("NONE");
  const [defaultRepositoryPermission, setDefaultRepositoryPermission] =
    useState<RepositoryPermission>("READ_ONLY");
  const [selectedRepoBindings, setSelectedRepoBindings] = useState<
    Record<string, RepositoryPermission>
  >({});
  const [selectedAttachments, setSelectedAttachments] = useState<
    AttachmentItem[]
  >([]);
  const [artifactsEnabled, setArtifactsEnabled] = useState(false);
  const [artifactsPublicByDefault, setArtifactsPublicByDefault] = useState(false);
  const [autoResolveOnSuccess, setAutoResolveOnSuccess] = useState(false);
  const [credSearch, setCredSearch] = useState("");
  const [credTypeFilter, setCredTypeFilter] = useState<string>("ALL");
  const [channelSearch, setChannelSearch] = useState("");
  const [repoSearch, setRepoSearch] = useState("");
  // Gatilhos (Cron + Webhook)
  const [cronEnabled, setCronEnabled] = useState(false);
  const [cronExpression, setCronExpression] = useState("0 8 * * 1-5");
  const [cronTimezone, setCronTimezone] = useState("America/Sao_Paulo");
  const [webhookEnabled, setWebhookEnabled] = useState(false);
  const [draftId, setDraftId] = useState<string>(() => generateUuidV4());
  const [webhookSlug, setWebhookSlug] = useState("");
  const [webhookUrlUseSlug, setWebhookUrlUseSlug] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState("");
  const [webhookFilterPath, setWebhookFilterPath] = useState("");
  const [webhookFilterEquals, setWebhookFilterEquals] = useState("");
  const [webhookAutoResolveSkipped, setWebhookAutoResolveSkipped] =
    useState(false);
  const [webhookUrlCopied, setWebhookUrlCopied] = useState(false);
  const [webhookSecretCopied, setWebhookSecretCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<RequiredFieldKey, string>>
  >({});
  const [isDraggingOverEditor, setIsDraggingOverEditor] = useState(false);
  const [showResourcesPanel, setShowResourcesPanel] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const slugInputRef = useRef<HTMLInputElement | null>(null);
  const webhookSlugInputRef = useRef<HTMLInputElement | null>(null);
  const webhookUrlCopyTimerRef = useRef<number | null>(null);
  const webhookSecretCopyTimerRef = useRef<number | null>(null);
  const providerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scriptTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Modal Executar (Play)
  const [playCard, setPlayCard] = useState<AutomationItem | null>(null);
  const [playArgs, setPlayArgs] = useState<Record<string, string>>({});
  const [playAttachments, setPlayAttachments] = useState<AttachmentItem[]>([]);
  const [running, setRunning] = useState(false);

  // Modal Pré-visualização do Prompt Final
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewText, setPreviewText] = useState("");
  const [previewIsCustom, setPreviewIsCustom] = useState(false);
  const [previewCopied, setPreviewCopied] = useState(false);

  const loadResources = async () => {
    try {
      const [providerRes, credRes, channelRes, reposRes, presetList] =
        await Promise.all([
          api.listAiProviders({ perPage: 500 }),
          api.listCredentials({ perPage: 500 }),
          api.listChannels({ perPage: 500 }),
          api.listRepositories({ perPage: 500 }).catch(() => ({
            items: [] as CodeRepositoryItem[],
            total: 0,
            page: 1,
            perPage: 500,
            totalPages: 1,
            summary: { totalCount: 0, readyCount: 0, totalDiskBytes: 0, baseDir: "/data/repos" },
          })),
          api
            .listWebhookFilterPresets()
            .catch(() => FALLBACK_WEBHOOK_FILTER_PRESETS),
        ]);
      setProviders(providerRes.items);
      setCredentials(credRes.items);
      setChannels(channelRes.items);
      setCodeRepos(reposRes.items);
      setWebhookFilterPresets(presetList);
    } catch {
      // silencioso para recursos auxiliares
    }
  };

  const loadAutomations = async () => {
    setLoading(true);
    try {
      const cardRes = await api.listAutomations({
        category: listFilters.category || undefined,
        executionMode: listFilters.executionMode || undefined,
        status: listFilters.status || undefined,
        trigger: listFilters.trigger || undefined,
        search: listSearch.trim() || undefined,
        page,
        perPage,
      });
      setCards(cardRes.items);
      setTotalCards(cardRes.total);
      setTotalPages(cardRes.totalPages);
      if (cardRes.categories) {
        setServerCategories(cardRes.categories);
      }
      if (cardRes.page !== page) {
        setPage(cardRes.page);
      }
      return cardRes.items;
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao carregar automações.",
      );
      return [];
    } finally {
      setLoading(false);
    }
  };

  const loadAll = async () => {
    const [cardList] = await Promise.all([loadAutomations(), loadResources()]);
    return cardList;
  };

  useEffect(() => {
    void loadResources();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAutomations();
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listSearch, listFilters, page, perPage]);

  const listCategoryOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of serverCategories) {
      const trimmed = cat.trim();
      if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
    }
    for (const card of cards) {
      const trimmed = card.category?.trim();
      if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
    }
    if (map.size === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        map.set(cat.toLowerCase(), cat);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((cat) => ({ value: cat, label: cat }));
  }, [cards, serverCategories]);

  const listFilterDefinitions = useMemo<FilterFieldDefinition[]>(() => {
    const modeOptions = [
      { value: "AI_PROMPT", label: MODE_LABELS.AI_PROMPT },
      { value: "SCRIPT_ONLY", label: MODE_LABELS.SCRIPT_ONLY },
    ];
    if (cards.some((c) => c.executionMode === "HYBRID_SCRIPT_THEN_AI")) {
      modeOptions.push({
        value: "HYBRID_SCRIPT_THEN_AI",
        label: MODE_LABELS.HYBRID_SCRIPT_THEN_AI,
      });
    }
    return [
      {
        key: "category",
        label: "Categoria",
        allLabel: "Todas as categorias",
        options: listCategoryOptions,
      },
      {
        key: "executionMode",
        label: "Modo",
        allLabel: "Todos os modos",
        options: modeOptions,
      },
      {
        key: "status",
        label: "Status",
        allLabel: "Todos os status",
        options: [
          { value: "ENABLED", label: "Ativo" },
          { value: "DISABLED", label: "Pausado" },
        ],
      },
      {
        key: "trigger",
        label: "Gatilho",
        allLabel: "Qualquer gatilho",
        options: [
          { value: "CRON", label: "Com agendamento (Cron)" },
          { value: "WEBHOOK", label: "Com Webhook" },
          { value: "MANUAL_ONLY", label: "Somente manual / API" },
        ],
      },
    ];
  }, [cards, listCategoryOptions]);

  const filteredCards = cards;
  const isFilteringAutomations = Boolean(
    listSearch.trim() || hasActiveFilters(listFilters),
  );

  const visibleCardIds = useMemo(
    () => filteredCards.map((card) => card.id),
    [filteredCards],
  );
  const {
    selectedIds,
    selectedCount,
    isSelected,
    toggleOne,
    toggleAllVisible,
    allVisibleSelected,
    someVisibleSelected,
    removeSelected,
    removeManySelected,
    clearSelection,
  } = useRowSelection(visibleCardIds, "automations");

  // Categorias dinâmicas: existentes nos cards + padrões + categoria atual
  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of DEFAULT_CATEGORIES) {
      map.set(cat.toLowerCase(), cat);
    }
    for (const cat of serverCategories) {
      const trimmed = cat.trim();
      if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
    }
    for (const card of cards) {
      const trimmed = card.category?.trim();
      if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
    }
    if (category.trim()) {
      map.set(category.trim().toLowerCase(), category.trim());
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [cards, category, serverCategories]);

  const cliProviders = useMemo(
    () => providers.filter((p) => !isApiDriver(p.driver, p.connectionType)),
    [providers],
  );

  const apiProviders = useMemo(
    () => providers.filter((p) => isApiDriver(p.driver, p.connectionType)),
    [providers],
  );

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === aiProviderId) || null,
    [providers, aiProviderId],
  );

  const providerModels = useMemo(() => {
    if (!selectedProvider) return [];
    const catalog = selectedProvider.modelCatalog || [];
    if (catalog.length > 0) {
      return catalog.map((m) => ({
        value: m.slug,
        label: m.displayName || m.slug,
      }));
    }
    return (selectedProvider.availableModels || []).map((m) => ({
      value: m,
      label: m,
    }));
  }, [selectedProvider]);

  const selectedModelLabel = useMemo(() => {
    if (aiModel === "default") return "Padrão do provedor";
    const found = providerModels.find((m) => m.value === aiModel);
    return found?.label || aiModel;
  }, [aiModel, providerModels]);

  const linkedCredentials = useMemo(
    () => credentials.filter((c) => selectedCredIds.includes(c.id)),
    [credentials, selectedCredIds],
  );

  const linkedChannels = useMemo(
    () => channels.filter((c) => selectedChannelIds.includes(c.id)),
    [channels, selectedChannelIds],
  );

  const linkedRepositories = useMemo(() => {
    if (repositoryAccessMode === "NONE") return [];
    if (repositoryAccessMode === "ALL") {
      return codeRepos.map((repository) => ({
        repository,
        permission: defaultRepositoryPermission,
      }));
    }
    return codeRepos
      .filter((r) => r.id in selectedRepoBindings)
      .map((repository) => ({
        repository,
        permission: selectedRepoBindings[repository.id] ?? "READ_ONLY",
      }));
  }, [
    codeRepos,
    repositoryAccessMode,
    defaultRepositoryPermission,
    selectedRepoBindings,
  ]);

  const credentialCategoryOptions = useMemo(() => {
    const knownOrder: CredentialType[] = [
      "SSH",
      "POSTGRESQL",
      "GITHUB_CLI",
      "AWS_CLI",
      "SUPABASE_CLI",
      "PORTAINER",
      "N8N",
      "DATADOG",
      "GRAFANA",
      "UPTIME_KUMA",
      "CUSTOM_ENV",
    ];
    const seen = new Set<string>();
    const opts: Array<{ value: string; label: string }> = [];
    for (const type of knownOrder) {
      seen.add(type);
      opts.push({
        value: type,
        label: CREDENTIAL_CATEGORY_LABELS[type] || type,
      });
    }
    for (const cred of credentials) {
      if (!seen.has(cred.type)) {
        seen.add(cred.type);
        opts.push({
          value: cred.type,
          label: CREDENTIAL_CATEGORY_LABELS[cred.type] || cred.type,
        });
      }
    }
    return opts;
  }, [credentials]);

  const filteredCredentials = useMemo(() => {
    const q = credSearch.trim().toLowerCase();
    return credentials.filter((c) => {
      if (credTypeFilter !== "ALL" && c.type !== credTypeFilter) {
        return false;
      }
      if (!q) return true;
      const typeLabel = (
        CREDENTIAL_CATEGORY_LABELS[c.type] || c.type
      ).toLowerCase();
      const envKeysMatch = getCredentialEnvKeys(c).some((k) =>
        k.toLowerCase().includes(q),
      );
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q) ||
        typeLabel.includes(q) ||
        envKeysMatch
      );
    });
  }, [credentials, credSearch, credTypeFilter]);

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.slug.toLowerCase().includes(q) ||
        ch.type.toLowerCase().includes(q),
    );
  }, [channels, channelSearch]);

  const filteredCodeRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return codeRepos;
    return codeRepos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.slug.toLowerCase().includes(q) ||
        r.defaultBranch.toLowerCase().includes(q) ||
        (r.language || "").toLowerCase().includes(q),
    );
  }, [codeRepos, repoSearch]);

  const clearFieldErrors = (...keys: RequiredFieldKey[]) => {
    setFieldErrors((prev) => {
      const hasAny = keys.some((k) => k in prev);
      if (!hasAny) return prev;
      const next = { ...prev };
      for (const k of keys) {
        delete next[k];
      }
      return next;
    });
  };

  const syncFormWithCard = (card: AutomationItem) => {
    setEditing(card);
    setDraftId(card.id);
    setSlug(card.slug);
    setSlugTouched(true);
    setName(card.name);
    setCategory(card.category || "Geral");
    setDescription(card.description || "");
    setExecutionMode(
      card.executionMode === "HYBRID_SCRIPT_THEN_AI"
        ? "AI_PROMPT"
        : card.executionMode,
    );
    setScriptContent(card.scriptContent || "");
    setPromptTemplate(card.promptTemplate || "");
    setTimeoutSec(String(card.timeoutSec || 300));
    setAiProviderId(card.aiProviderId ?? "none");
    setAiModel(card.aiModel || "default");
    setAiEffort(String(card.aiOptions?.effort || "default"));
    setSelectedCredIds(card.credentialIds || []);
    setSelectedChannelIds(card.channelIds || []);
    setRepositoryAccessMode(card.repositoryAccessMode || "NONE");
    setDefaultRepositoryPermission(
      card.defaultRepositoryPermission || "READ_ONLY",
    );
    const repoMap: Record<string, RepositoryPermission> = {};
    for (const b of card.repositoryBindings || []) {
      repoMap[b.repositoryId] = b.permission || "READ_ONLY";
    }
    setSelectedRepoBindings(repoMap);
    setSelectedAttachments(
      (card.attachments || []).filter((a) => a.storedInContainer !== false),
    );
    setArtifactsEnabled(Boolean(card.artifactsEnabled));
    setArtifactsPublicByDefault(
      Boolean(card.artifactsEnabled && card.artifactsPublicByDefault),
    );
    setAutoResolveOnSuccess(Boolean(card.autoResolveOnSuccess));
    setCronEnabled(Boolean(card.cronEnabled));
    setCronExpression(card.cronExpression || "0 8 * * 1-5");
    setCronTimezone(card.cronTimezone || "America/Sao_Paulo");
    setWebhookEnabled(Boolean(card.webhookEnabled));
    setWebhookSlug(card.webhookSlug || card.slug);
    setWebhookSecret("");
    setWebhookFilterPath(String(card.webhookFilterExpr?.path || ""));
    setWebhookFilterEquals(
      card.webhookFilterExpr?.equals !== undefined &&
        card.webhookFilterExpr?.equals !== null
        ? String(card.webhookFilterExpr.equals)
        : "",
    );
    setWebhookAutoResolveSkipped(Boolean(card.webhookAutoResolveSkipped));
  };

  const openCreate = () => {
    setEditing(null);
    setDraftId(generateUuidV4());
    setEditorTab("general");
    setSlug("");
    setSlugTouched(false);
    setName("");
    setCategory("Infraestrutura");
    setDescription("");
    setExecutionMode("AI_PROMPT");
    setScriptContent(
      '#!/usr/bin/env bash\nset -euo pipefail\necho "Execução concluída"\n',
    );
    setPromptTemplate("");
    setTimeoutSec("300");
    setAiProviderId("none");
    setAiModel("default");
    setAiEffort("default");
    setSelectedCredIds([]);
    setSelectedChannelIds([]);
    setRepositoryAccessMode("NONE");
    setDefaultRepositoryPermission("READ_ONLY");
    setSelectedRepoBindings({});
    setSelectedAttachments([]);
    setCredSearch("");
    setCredTypeFilter("ALL");
    setChannelSearch("");
    setRepoSearch("");
    setArtifactsEnabled(false);
    setArtifactsPublicByDefault(false);
    setAutoResolveOnSuccess(false);
    setCronEnabled(false);
    setCronExpression("0 8 * * 1-5");
    setCronTimezone("America/Sao_Paulo");
    setWebhookEnabled(false);
    setWebhookSlug("");
    setWebhookUrlUseSlug(false);
    setWebhookSecret("");
    setWebhookFilterPath("");
    setWebhookFilterEquals("");
    setWebhookAutoResolveSkipped(false);
    setFieldErrors({});
    setEditorOpen(true);
  };

  const openEdit = (card: AutomationItem) => {
    syncFormWithCard(card);
    setWebhookUrlUseSlug(false);
    setEditorTab("general");
    setCredSearch("");
    setCredTypeFilter("ALL");
    setChannelSearch("");
    setRepoSearch("");
    setFieldErrors({});
    setEditorOpen(true);
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (nextName.trim().length >= 2) {
      clearFieldErrors("name");
    }
    if (!editing && !slugTouched) {
      const generatedSlug = slugify(nextName);
      setSlug(generatedSlug);
      if (generatedSlug.length >= 2) {
        clearFieldErrors("slug");
      }
    }
  };

  const handleInsertToken = (token: string) => {
    const isScript = executionMode === "SCRIPT_ONLY";
    const textarea = isScript
      ? scriptTextareaRef.current
      : promptTextareaRef.current;
    const currentVal = isScript ? scriptContent : promptTemplate;
    const setter = isScript ? setScriptContent : setPromptTemplate;

    if (!textarea) {
      const separator =
        currentVal && !currentVal.endsWith(" ") && !currentVal.endsWith("\n")
          ? " "
          : "";
      setter(`${currentVal}${separator}${token}`);
      return;
    }

    const start = textarea.selectionStart ?? currentVal.length;
    const end = textarea.selectionEnd ?? currentVal.length;
    const before = currentVal.slice(0, start);
    const after = currentVal.slice(end);
    const needsSpaceBefore = before.length > 0 && !/\s$/.test(before);
    const needsSpaceAfter = after.length > 0 && !/^\s/.test(after);
    const inserted = `${needsSpaceBefore ? " " : ""}${token}${needsSpaceAfter ? " " : ""}`;
    const nextVal = `${before}${inserted}${after}`;
    setter(nextVal);

    requestAnimationFrame(() => {
      textarea.focus();
      const caret = start + inserted.length;
      textarea.setSelectionRange(caret, caret);
    });
  };

  const handleEditorDrop = (e: React.DragEvent<HTMLTextAreaElement>) => {
    const token = e.dataTransfer.getData("text/plain");
    setIsDraggingOverEditor(false);
    if (!token) return;
    e.preventDefault();
    handleInsertToken(token);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();

    const trimmedName = name.trim();
    const trimmedSlug = slug.trim().toLowerCase();
    const isScript = executionMode === "SCRIPT_ONLY";

    const nextErrors: Partial<Record<RequiredFieldKey, string>> = {};

    if (!trimmedName) {
      nextErrors.name = "Informe o nome da automação.";
    } else if (trimmedName.length < 2) {
      nextErrors.name = "O nome deve ter pelo menos 2 caracteres.";
    }

    if (!trimmedSlug) {
      nextErrors.slug = "Informe o slug único da automação.";
    } else if (trimmedSlug.length < 2) {
      nextErrors.slug = "O slug deve ter pelo menos 2 caracteres.";
    } else if (!/^[a-z0-9-]+$/.test(trimmedSlug)) {
      nextErrors.slug =
        "O slug deve conter apenas letras minúsculas, números e hífens.";
    }

    if (!isScript && (!aiProviderId || aiProviderId === "none")) {
      nextErrors.aiProviderId = "Selecione um provedor de IA.";
    }

    const rawWebhookSlug = webhookSlug.trim().toLowerCase();
    const effectiveWebhookSlug = webhookEnabled
      ? rawWebhookSlug || trimmedSlug
      : rawWebhookSlug.length >= 2 && /^[a-z0-9-]+$/.test(rawWebhookSlug)
        ? rawWebhookSlug
        : (editing?.webhookSlug ?? null);

    if (webhookEnabled && effectiveWebhookSlug) {
      if (effectiveWebhookSlug.length < 2) {
        nextErrors.webhookSlug =
          "O slug do webhook deve ter pelo menos 2 caracteres.";
      } else if (!/^[a-z0-9-]+$/.test(effectiveWebhookSlug)) {
        nextErrors.webhookSlug =
          "O slug do webhook deve conter apenas letras minúsculas, números e hífens.";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);

      if (nextErrors.name || nextErrors.slug) {
        setEditorTab("general");
        requestAnimationFrame(() => {
          if (nextErrors.name) {
            nameInputRef.current?.focus();
          } else {
            slugInputRef.current?.focus();
          }
        });
      } else if (nextErrors.aiProviderId) {
        setEditorTab("provider");
        requestAnimationFrame(() => {
          providerTriggerRef.current?.focus();
        });
      } else if (nextErrors.webhookSlug) {
        setEditorTab("triggers");
        requestAnimationFrame(() => {
          webhookSlugInputRef.current?.focus();
        });
      }
      return;
    }

    setFieldErrors({});

    const webhookFilterExpr =
      webhookFilterPath.trim() && webhookFilterEquals.trim() !== ""
        ? {
            path: webhookFilterPath.trim(),
            equals: webhookFilterEquals.trim(),
          }
        : null;

    const payload = {
      slug: trimmedSlug,
      name: trimmedName,
      category: category.trim() || "Geral",
      description: description.trim(),
      executionMode,
      scriptContent: isScript ? scriptContent || null : null,
      promptTemplate: isScript ? null : promptTemplate || null,
      argsSchema: editing?.argsSchema ?? [],
      timeoutSec: parseInt(timeoutSec, 10) || 300,
      aiProviderId: isScript || aiProviderId === "none" ? null : aiProviderId,
      aiModel: isScript || aiModel === "default" ? null : aiModel,
      aiOptions: isScript || aiEffort === "default" ? {} : { effort: aiEffort },
      credentialIds: selectedCredIds,
      channelIds: selectedChannelIds,
      repositoryAccessMode,
      defaultRepositoryPermission,
      repositoryBindings:
        repositoryAccessMode === "SELECTED"
          ? Object.entries(selectedRepoBindings).map(
              ([repositoryId, permission]) => ({
                repositoryId,
                permission,
              }),
            )
          : [],
      tagFilters: editing?.tagFilters ?? [],
      artifactsEnabled,
      artifactsPublicByDefault: artifactsEnabled ? artifactsPublicByDefault : false,
      autoResolveOnSuccess,
      attachmentIds: selectedAttachments.map((a) => a.id),
      cronEnabled,
      cronExpression: cronEnabled ? cronExpression.trim() || null : cronExpression.trim() || null,
      cronTimezone,
      webhookEnabled,
      webhookSlug: effectiveWebhookSlug,
      ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
      webhookFilterExpr,
      webhookAutoResolveSkipped,
    };

    setSaving(true);
    try {
      if (editing) {
        const updated = await api.updateAutomation(editing.id, payload);
        await loadAll();
        syncFormWithCard(updated);
        toastSuccess("Automação atualizada com sucesso.");
      } else {
        await api.createAutomation({ id: draftId, ...payload });
        setEditorOpen(false);
        await loadAll();
        toastSuccess("Automação criada com sucesso.");
      }
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao salvar automação.",
      );
    } finally {
      setSaving(false);
    }
  };

  const openPlay = (card: AutomationItem) => {
    const defaults: Record<string, string> = {};
    for (const arg of card.argsSchema || []) {
      defaults[arg.name] = arg.default !== undefined ? String(arg.default) : "";
    }
    setPlayArgs(defaults);
    setPlayAttachments([]);
    setPlayCard(card);
  };

  const handleRun = async (e: FormEvent) => {
    e.preventDefault();
    if (!playCard) return;
    setRunning(true);
    try {
      const res = await api.runAutomation(
        playCard.id,
        playArgs,
        playAttachments.map((a) => a.id),
      );
      setPlayCard(null);
      setPlayAttachments([]);
      setEditorOpen(false);
      navigate(`/executions/${res.executionId}`, {
        state: buildDetailNavState("/automations", "Automações"),
      });
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao iniciar execução.",
      );
    } finally {
      setRunning(false);
    }
  };

  const handleToggle = async (card: AutomationItem) => {
    try {
      await api.toggleAutomation(card.id);
      const list = await loadAll();
      if (editing?.id === card.id) {
        const refreshed = list.find((c) => c.id === card.id);
        if (refreshed) setEditing(refreshed);
      }
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao alterar status da automação.",
      );
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteAutomation(id);
      removeSelected(id);
      if (editing?.id === id) {
        setEditorOpen(false);
        setEditing(null);
      }
      await loadAll();
      toastSuccess("Automação removida com sucesso.");
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao remover automação.",
      );
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    const targetIds = [...selectedIds];
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteAutomation(id)),
    );
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === "fulfilled",
    );
    const failedCount = targetIds.length - succeededIds.length;

    if (succeededIds.length > 0) {
      removeManySelected(succeededIds);
      if (editing && succeededIds.includes(editing.id)) {
        setEditorOpen(false);
        setEditing(null);
      }
      if (playCard && succeededIds.includes(playCard.id)) {
        setPlayCard(null);
      }
      await loadAll();
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? "1 automação removida com sucesso."
          : `${succeededIds.length} automações removidas com sucesso.`,
      );
    } else {
      toastError(
        `Não foi possível remover ${failedCount} de ${targetIds.length} automação(ões).`,
      );
    }
  };

  const toggleCredSelection = (credId: string, checked: boolean) => {
    setSelectedCredIds((prev) =>
      checked
        ? Array.from(new Set([...prev, credId]))
        : prev.filter((id) => id !== credId),
    );
  };

  const toggleChannelSelection = (channelId: string, checked: boolean) => {
    setSelectedChannelIds((prev) =>
      checked
        ? Array.from(new Set([...prev, channelId]))
        : prev.filter((id) => id !== channelId),
    );
  };

  const getCardCredentialNames = (card: AutomationItem) =>
    credentials.filter((c) => card.credentialIds.includes(c.id));

  const getCardChannelNames = (card: AutomationItem) =>
    channels.filter((c) => (card.channelIds || []).includes(c.id));

  const handleOpenPromptPreview = async () => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewText("");
    setPreviewCopied(false);
    try {
      const res = await api.previewPrompt({
        promptTemplate,
        credentialIds: selectedCredIds,
        channelIds: selectedChannelIds,
        repositoryAccessMode,
        defaultRepositoryPermission,
        repositoryBindings:
          repositoryAccessMode === "SELECTED"
            ? Object.entries(selectedRepoBindings).map(
                ([repositoryId, permission]) => ({
                  repositoryId,
                  permission,
                }),
              )
            : [],
        automationName: name || "Nova Automação",
        automationSlug: slug || "nova-automacao",
        attachmentIds: selectedAttachments.map((a) => a.id),
        artifactsEnabled,
        artifactsPublicByDefault: artifactsEnabled ? artifactsPublicByDefault : false,
      });
      setPreviewText(res.finalPrompt);
      setPreviewIsCustom(res.isCustomEnvelope);
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao gerar pré-visualização.",
      );
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCopyPreview = async () => {
    if (!previewText) return;
    await navigator.clipboard.writeText(previewText);
    setPreviewCopied(true);
    setTimeout(() => setPreviewCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Automações
          </h1>
          <p className="text-sm text-muted-foreground">
            Crie prompts de IA e scripts Bash conectados diretamente às suas
            credenciais do Hub.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          {canEdit && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-2 size-4" />
              Nova Automação
            </Button>
          )}
        </div>
      </div>

      {!loading && totalCards === 0 && !isFilteringAutomations ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Nenhuma Automação cadastrada</CardTitle>
            <CardDescription>
              Crie sua primeira automação pela interface ou via API REST (
              <code>POST /api/automations</code>).
            </CardDescription>
          </CardHeader>
          {canEdit && (
            <CardFooter>
              <Button size="sm" onClick={openCreate}>
                <Plus className="mr-2 size-4" />
                Criar primeira Automação
              </Button>
            </CardFooter>
          )}
        </Card>
      ) : (
        <>
          <DataListToolbar
            searchValue={listSearch}
            onSearchChange={setListSearch}
            searchPlaceholder="Buscar por nome ou slug..."
            filters={listFilterDefinitions}
            filterValues={listFilters}
            onFilterValuesChange={setListFilters}
            selectedCount={selectedCount}
            onClearSelection={clearSelection}
            toolbarActions={
              canEdit ? (
                <BulkDeleteActionsMenu
                  selectedCount={selectedCount}
                  singularLabel="automação"
                  pluralLabel="automações"
                  gender="f"
                  confirmDescription={
                    selectedCount === 1
                      ? "A automação selecionada será removida das listagens. O histórico anterior de execuções é preservado."
                      : `As ${selectedCount} automações selecionadas serão removidas das listagens. O histórico anterior de execuções é preservado.`
                  }
                  onConfirmDelete={handleBulkDelete}
                />
              ) : undefined
            }
          />

          {viewMode === "table" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Automações cadastradas ({totalCards.toLocaleString("pt-BR")})
                </CardTitle>
                <CardDescription>
                  Clique em uma automação para visualizar ou editar detalhes, ou acione
                  diretamente pelo botão Executar.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={allVisibleSelected}
                          indeterminate={someVisibleSelected}
                          onCheckedChange={() => toggleAllVisible()}
                          disabled={loading || filteredCards.length === 0}
                          aria-label="Selecionar todas as automações listadas"
                        />
                      </TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead>Modo</TableHead>
                      <TableHead>Provedor / Modelo</TableHead>
                      <TableHead>Ativo</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={7}>
                          <LoadingState compact />
                        </TableCell>
                      </TableRow>
                    ) : filteredCards.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="py-8 text-center text-sm text-muted-foreground"
                        >
                          Nenhuma automação encontrada para a busca ou filtros aplicados.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredCards.map((card) => (
                  <TableRow
                    key={card.id}
                    data-state={isSelected(card.id) ? "selected" : undefined}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => openEdit(card)}
                  >
                    <TableCell
                      className="w-10"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={isSelected(card.id)}
                        onCheckedChange={(checked) =>
                          toggleOne(card.id, Boolean(checked))
                        }
                        aria-label={`Selecionar automação ${card.name}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <FileCode2 className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                        <div>
                          <div className="font-medium">{card.name}</div>
                          <div className="font-mono text-xs text-muted-foreground">
                            {card.slug}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{card.category}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">
                          {MODE_LABELS[card.executionMode]}
                        </Badge>
                        {card.cronEnabled && (
                          <Badge variant="outline" className="gap-1 text-sky-700 dark:text-sky-400">
                            <Clock className="size-3" /> Cron
                          </Badge>
                        )}
                        {card.webhookEnabled && (
                          <Badge variant="outline" className="gap-1 text-emerald-700 dark:text-emerald-400">
                            <Webhook className="size-3" /> Webhook
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {card.executionMode !== "SCRIPT_ONLY" && card.aiProvider
                        ? `${card.aiProvider.name} · ${card.aiModel || card.aiProvider.defaultModel || "padrão"}`
                        : "—"}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {canEdit ? (
                        <Switch
                          checked={card.isEnabled}
                          onCheckedChange={() => handleToggle(card)}
                          aria-label="Ativar ou pausar automação"
                        />
                      ) : (
                        <Badge
                          variant={card.isEnabled ? "secondary" : "outline"}
                        >
                          {card.isEnabled ? "Ativo" : "Pausado"}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell
                      className="text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex justify-end gap-1.5">
                        {canEdit && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!card.isEnabled}
                            onClick={() => openPlay(card)}
                          >
                            <Play className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                            Executar
                          </Button>
                        )}
                        <Button size="sm" onClick={() => openEdit(card)}>
                          {canEdit ? "Configurar" : "Detalhes"}
                        </Button>
                        {canEdit && (
                          <AlertDialog>
                            <AlertDialogTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Remover automação"
                                  title="Remover automação"
                                >
                                  <Trash2 className="size-4 text-destructive" />
                                </Button>
                              }
                            />
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remover Automação?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  A automação <strong>{card.name}</strong> será removida das listagens. O histórico anterior de execuções é preservado.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDelete(card.id)}>
                                  Remover
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
              </TableBody>
            </Table>

            <TablePaginationBar
              total={totalCards}
              page={page}
              perPage={perPage}
              totalPages={totalPages}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              disabled={loading}
            />
          </CardContent>
        </Card>
      ) : loading ? (
        <LoadingState />
      ) : filteredCards.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Nenhuma automação encontrada para a busca ou filtros aplicados.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCards.map((card) => (
            <Card
              key={card.id}
              className={cn(
                "flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30",
                isSelected(card.id) && "ring-2 ring-primary/40",
              )}
              onClick={() => openEdit(card)}
            >
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected(card.id)}
                          onCheckedChange={(checked) =>
                            toggleOne(card.id, Boolean(checked))
                          }
                          aria-label={`Selecionar automação ${card.name}`}
                        />
                      </div>
                      <FileCode2 className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                      <CardTitle className="text-base">{card.name}</CardTitle>
                    </div>
                    <CardDescription className="font-mono text-xs">
                      {card.slug}
                    </CardDescription>
                  </div>
                  {canEdit && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={card.isEnabled}
                        onCheckedChange={() => handleToggle(card)}
                        aria-label="Ativar ou pausar automação"
                      />
                    </div>
                  )}
                </div>
                {card.description && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {card.description}
                  </p>
                )}
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline">{card.category}</Badge>
                  <Badge variant="secondary">
                    {MODE_LABELS[card.executionMode]}
                  </Badge>
                  {card.executionMode !== "SCRIPT_ONLY" && card.aiProvider && (
                    <Badge variant="outline">
                      {card.aiProvider.name} ·{" "}
                      {card.aiModel || card.aiProvider.defaultModel || "padrão"}
                    </Badge>
                  )}
                  {card.cronEnabled && (
                    <Badge variant="outline" className="gap-1 text-sky-700 dark:text-sky-400">
                      <Clock className="size-3" /> Cron
                    </Badge>
                  )}
                  {card.webhookEnabled && (
                    <Badge variant="outline" className="gap-1 text-emerald-700 dark:text-emerald-400">
                      <Webhook className="size-3" /> Webhook
                    </Badge>
                  )}
                  {card.artifactsEnabled && (
                    <Badge variant="outline" className="gap-1 text-violet-700 dark:text-violet-400">
                      {card.artifactsPublicByDefault ? (
                        <Globe className="size-3" />
                      ) : (
                        <FileText className="size-3" />
                      )}
                      {card.artifactsPublicByDefault ? "Artefatos públicos" : "Artefatos"}
                    </Badge>
                  )}
                </div>
                {(card.credentialIds.length > 0 ||
                  (card.channelIds?.length || 0) > 0) && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {card.credentialIds.length > 0 && (
                      <span className="flex items-center gap-1.5">
                        <KeyRound className="size-3.5 text-amber-600 dark:text-amber-400" />
                        {card.credentialIds.length} credencial(is)
                      </span>
                    )}
                    {(card.channelIds?.length || 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <MessageSquare className="size-3.5 text-sky-600 dark:text-sky-400" />
                        {card.channelIds?.length} canal(is)
                      </span>
                    )}
                  </div>
                )}
              </CardContent>

              <CardFooter
                className="flex items-center justify-between gap-2 border-t pt-4"
                onClick={(e) => e.stopPropagation()}
              >
                {canEdit ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!card.isEnabled}
                    onClick={() => openPlay(card)}
                  >
                    <Play className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                    Executar
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <Button size="sm" onClick={() => openEdit(card)}>
                    {canEdit ? "Configurar" : "Detalhes"}
                  </Button>
                  {canEdit && (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Remover automação"
                            title="Remover automação"
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover Automação?</AlertDialogTitle>
                          <AlertDialogDescription>
                            A automação <strong>{card.name}</strong> será removida das listagens. O histórico anterior de execuções é preservado.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(card.id)}>
                            Remover
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {viewMode !== "table" && filteredCards.length > 0 && (
        <TablePaginationBar
          total={totalCards}
          page={page}
          perPage={perPage}
          totalPages={totalPages}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
          disabled={loading}
        />
      )}
        </>
      )}

      {/* Modal Criar / Editar / Detalhes do Card */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
          <form onSubmit={handleSave} noValidate>
            <DialogHeader>
              <div className="flex items-center justify-between gap-2 pr-6">
                <div className="flex items-center gap-2">
                  <FileCode2 className="size-5 text-violet-600 dark:text-violet-400" />
                  <DialogTitle>
                    {editing ? editing.name : "Nova Automação"}
                  </DialogTitle>
                </div>
                {editing && (
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={editing.isEnabled ? "secondary" : "outline"}
                    >
                      {editing.isEnabled ? "Ativo" : "Pausado"}
                    </Badge>
                    {canEdit && editing.isEnabled && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openPlay(editing)}
                      >
                        <Play className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                        Executar
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <DialogDescription>
                {editing
                  ? `${MODE_LABELS[editing.executionMode]} · ${editing.slug}`
                  : "Defina o objetivo da automação, escreva o prompt ou script e vincule credenciais e canais."}
              </DialogDescription>
            </DialogHeader>

            <Tabs
              value={editorTab}
              onValueChange={(v) =>
                setEditorTab(
                  v as "general" | "code" | "provider" | "resources" | "triggers",
                )
              }
              className="my-4"
            >
              <TabsList className="w-full md:grid md:grid-cols-5">
                <TabsTrigger value="general" className="gap-1.5">
                  <span>Geral</span>
                  {Boolean(fieldErrors.name || fieldErrors.slug) && (
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full bg-destructive"
                    />
                  )}
                </TabsTrigger>
                <TabsTrigger value="code">
                  {executionMode === "SCRIPT_ONLY" ? "Script Bash" : "Prompt"}
                </TabsTrigger>
                <TabsTrigger value="provider" className="gap-1.5">
                  <span>Provedor</span>
                  {executionMode !== "SCRIPT_ONLY" &&
                    Boolean(fieldErrors.aiProviderId) && (
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-destructive"
                      />
                    )}
                </TabsTrigger>
                <TabsTrigger value="resources">Recursos</TabsTrigger>
                <TabsTrigger value="triggers">Gatilhos</TabsTrigger>
              </TabsList>

              {/* ABA 1: GERAL */}
              <TabsContent value="general" className="mt-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="card-name">
                      Nome{" "}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </Label>
                    <Input
                      ref={nameInputRef}
                      id="card-name"
                      name="name"
                      placeholder="Ex: Varredura SSH (RAM e Disco)"
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      disabled={!canEdit}
                      aria-required="true"
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={
                        fieldErrors.name ? "card-name-error" : undefined
                      }
                    />
                    {fieldErrors.name && (
                      <p
                        id="card-name-error"
                        className="text-xs text-destructive"
                      >
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="card-slug">
                      Slug único{" "}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </Label>
                    <Input
                      ref={slugInputRef}
                      id="card-slug"
                      name="slug"
                      placeholder="Ex: ssh-health-scan"
                      value={slug}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => {
                        const nextSlug = e.target.value;
                        setSlugTouched(true);
                        setSlug(nextSlug);
                        const trimmed = nextSlug.trim().toLowerCase();
                        if (trimmed.length >= 2 && /^[a-z0-9-]+$/.test(trimmed)) {
                          clearFieldErrors("slug");
                        }
                      }}
                      disabled={!canEdit}
                      aria-required="true"
                      aria-invalid={Boolean(fieldErrors.slug)}
                      aria-describedby={
                        fieldErrors.slug ? "card-slug-error" : undefined
                      }
                    />
                    {fieldErrors.slug && (
                      <p
                        id="card-slug-error"
                        className="text-xs text-destructive"
                      >
                        {fieldErrors.slug}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Categoria</Label>
                    <CategoryCombobox
                      value={category}
                      onChange={setCategory}
                      categories={availableCategories}
                      disabled={!canEdit}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Modo de execução</Label>
                    <Select
                      value={executionMode}
                      onValueChange={(val) => {
                        if (val) {
                          const nextMode = val as ExecutionMode;
                          setExecutionMode(nextMode);
                          if (nextMode === "SCRIPT_ONLY") {
                            clearFieldErrors("aiProviderId");
                          }
                        }
                      }}
                      disabled={!canEdit}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>{MODE_LABELS[executionMode]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AI_PROMPT">Prompt de IA</SelectItem>
                        <SelectItem value="SCRIPT_ONLY">
                          Script Bash Puro
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="card-desc">Descrição</Label>
                  <Textarea
                    id="card-desc"
                    placeholder="O que esta automação faz e quando deve ser acionada..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={!canEdit}
                    rows={3}
                  />
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <FileText className="size-4 text-violet-600 dark:text-violet-400" />
                    <span>Artefatos de Execução</span>
                  </div>

                  <div className="divide-y">
                    <div className="flex items-center justify-between gap-4 pb-3">
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="card-artifacts-enabled"
                          className="cursor-pointer text-sm font-medium leading-none"
                        >
                          Habilitar geração de artefatos
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Permite gerar e disponibilizar arquivos nos formatos habilitados em Configurações (como relatórios Markdown, tabelas CSV e exportações).
                        </p>
                      </div>
                      <Switch
                        id="card-artifacts-enabled"
                        checked={artifactsEnabled}
                        disabled={!canEdit}
                        onCheckedChange={(enabled) => {
                          setArtifactsEnabled(enabled);
                          if (!enabled) {
                            setArtifactsPublicByDefault(false);
                          }
                        }}
                        aria-label="Habilitar geração de artefatos"
                      />
                    </div>

                    <div
                      className={cn(
                        "flex items-center justify-between gap-4 pt-3 transition-opacity",
                        !artifactsEnabled && "opacity-50",
                      )}
                    >
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="card-artifacts-public"
                          className={cn(
                            "flex items-center gap-1.5 text-sm font-medium leading-none",
                            artifactsEnabled
                              ? "cursor-pointer"
                              : "cursor-not-allowed",
                          )}
                        >
                          <Globe className="size-3.5 text-muted-foreground" />
                          Disponibilizar artefatos gerados publicamente
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Quando ativado, os artefatos gerados por esta automação poderão ser lidos via link público (sem login), sem acesso ao restante do sistema. A visibilidade também pode ser alterada individualmente na tela de Artefatos.
                        </p>
                      </div>
                      <Switch
                        id="card-artifacts-public"
                        checked={artifactsEnabled && artifactsPublicByDefault}
                        disabled={!canEdit || !artifactsEnabled}
                        onCheckedChange={setArtifactsPublicByDefault}
                        aria-label="Disponibilizar artefatos gerados publicamente"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <CheckCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Resolução de Execuções</span>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <Label
                        htmlFor="card-auto-resolve-on-success"
                        className={cn(
                          "text-sm font-medium leading-none",
                          canEdit ? "cursor-pointer" : "cursor-not-allowed",
                        )}
                      >
                        Marcar automaticamente como resolvida ao concluir com sucesso
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Execuções finalizadas com status Sucesso são marcadas automaticamente como resolvidas. Falhas e alertas continuam ficando &ldquo;Em aberto&rdquo;.
                      </p>
                    </div>
                    <Switch
                      id="card-auto-resolve-on-success"
                      checked={autoResolveOnSuccess}
                      disabled={!canEdit}
                      onCheckedChange={setAutoResolveOnSuccess}
                      aria-label="Marcar automaticamente como resolvida ao concluir com sucesso"
                    />
                  </div>
                </div>
              </TabsContent>

              {/* ABA 2: PROMPT / SCRIPT + PAINEL LATERAL COLAPSÁVEL */}
              <TabsContent value="code" className="mt-4">
                <div
                  className={cn(
                    "grid gap-4",
                    showResourcesPanel && "md:grid-cols-[minmax(0,1fr)_270px]",
                  )}
                >
                  <div className="min-w-0 space-y-2">
                    {executionMode === "SCRIPT_ONLY" ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor="card-script">Script Bash</Label>
                            <Popover>
                              <PopoverTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="Informações sobre variáveis de ambiente"
                                    className="inline-flex size-5 items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-500/10 dark:text-sky-400"
                                  >
                                    <Info className="size-3.5" />
                                  </button>
                                }
                              />
                              <PopoverContent
                                align="start"
                                className="w-80 text-xs leading-relaxed"
                              >
                                <p className="font-medium text-foreground">
                                  Injeção automática de credenciais
                                </p>
                                <p className="mt-1 text-muted-foreground">
                                  As credenciais e recursos vinculados ficam
                                  disponíveis automaticamente no ambiente de
                                  execução. Caso queira posicionar variáveis
                                  manualmente, abra o painel <strong>Recursos</strong>.
                                </p>
                              </PopoverContent>
                            </Popover>
                          </div>

                          <PromptContextToggleButton
                            open={showResourcesPanel}
                            onToggle={() => setShowResourcesPanel((prev) => !prev)}
                            count={
                              linkedCredentials.length +
                              linkedRepositories.length +
                              selectedAttachments.length +
                              linkedChannels.length
                            }
                          />
                        </div>
                        <BashScriptEditor
                          ref={scriptTextareaRef}
                          id="card-script"
                          value={scriptContent}
                          onChange={(e) => setScriptContent(e.target.value)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "copy";
                            setIsDraggingOverEditor(true);
                          }}
                          onDragLeave={() => setIsDraggingOverEditor(false)}
                          onDrop={handleEditorDrop}
                          isDraggingOver={isDraggingOverEditor}
                          disabled={!canEdit}
                          rows={13}
                          placeholder={"#!/usr/bin/env bash\nset -euo pipefail\necho 'Executando automação...'"}
                        />
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor="card-prompt">
                              Prompt para o Agente de IA
                            </Label>
                            <Popover>
                              <PopoverTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="Como funcionam as credenciais no prompt"
                                    className="inline-flex size-5 items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-500/10 dark:text-sky-400"
                                  >
                                    <Info className="size-3.5" />
                                  </button>
                                }
                              />
                              <PopoverContent
                                align="start"
                                className="w-80 text-xs leading-relaxed"
                              >
                                <p className="font-medium text-foreground">
                                  Contexto automático de credenciais
                                </p>
                                <p className="mt-1 text-muted-foreground">
                                  As credenciais vinculadas em{" "}
                                  <strong>Recursos</strong> são injetadas
                                  automaticamente no contexto da IA — você não
                                  precisa escrever variáveis manualmente. Se
                                  quiser referenciar um item específico no
                                  texto, abra o painel <strong>Recursos</strong>.
                                </p>
                              </PopoverContent>
                            </Popover>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={handleOpenPromptPreview}
                            >
                              <Eye className="mr-1.5 size-3.5" />
                              Visualizar prompt final
                            </Button>
                            <PromptContextToggleButton
                              open={showResourcesPanel}
                              onToggle={() => setShowResourcesPanel((prev) => !prev)}
                              count={
                                linkedCredentials.length +
                                linkedRepositories.length +
                                selectedAttachments.length +
                                linkedChannels.length
                              }
                            />
                          </div>
                        </div>
                        <Textarea
                          ref={promptTextareaRef}
                          id="card-prompt"
                          value={promptTemplate}
                          onChange={(e) => setPromptTemplate(e.target.value)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "copy";
                            setIsDraggingOverEditor(true);
                          }}
                          onDragLeave={() => setIsDraggingOverEditor(false)}
                          onDrop={handleEditorDrop}
                          disabled={!canEdit}
                          className={cn(
                            "min-h-[300px] text-sm leading-relaxed transition-all",
                            isDraggingOverEditor &&
                              "border-primary ring-2 ring-primary/30",
                          )}
                          rows={13}
                          placeholder="Ex: Faça uma varredura nessas máquinas SSH e reporte o uso de RAM, uso de disco e de CPU em um resumo bem formatado."
                        />
                      </>
                    )}
                  </div>

                  {showResourcesPanel && (
                    <PromptContextPanel
                      mode={executionMode}
                      linkedCredentials={linkedCredentials}
                      linkedChannels={linkedChannels}
                      linkedRepositories={linkedRepositories}
                      linkedAttachments={selectedAttachments}
                      repositoryAccessMode={repositoryAccessMode}
                      onInsertToken={handleInsertToken}
                      onGoToResources={() => setEditorTab("resources")}
                      onCollapse={() => setShowResourcesPanel(false)}
                      disabled={!canEdit}
                    />
                  )}
                </div>
              </TabsContent>

              {/* ABA 3: PROVEDOR DE IA */}
              <TabsContent value="provider" className="mt-4 space-y-4">
                {executionMode === "AI_PROMPT" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="card-ai-provider">
                        Provedor de IA{" "}
                        <span aria-hidden="true" className="text-destructive">
                          *
                        </span>
                      </Label>
                      <Select
                        value={aiProviderId}
                        onValueChange={(val) => {
                          if (val && val !== "none") {
                            setAiProviderId(val);
                            setAiModel("default");
                            setAiEffort("default");
                            clearFieldErrors("aiProviderId");
                          }
                        }}
                        disabled={!canEdit}
                      >
                        <SelectTrigger
                          ref={providerTriggerRef}
                          id="card-ai-provider"
                          aria-required="true"
                          aria-invalid={Boolean(fieldErrors.aiProviderId)}
                          aria-describedby={
                            fieldErrors.aiProviderId
                              ? "card-ai-provider-error"
                              : undefined
                          }
                          className={cn(
                            "w-full",
                            !selectedProvider && "text-muted-foreground",
                          )}
                        >
                          <SelectValue>
                            {selectedProvider
                              ? selectedProvider.name
                              : "Selecione um provedor..."}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {cliProviders.length > 0 && (
                            <SelectGroup>
                              <SelectLabel>Agentes Binários (CLI)</SelectLabel>
                              {cliProviders.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          )}
                          {apiProviders.length > 0 && (
                            <SelectGroup>
                              <SelectLabel>Agentes via API</SelectLabel>
                              {apiProviders.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          )}
                        </SelectContent>
                      </Select>
                      {fieldErrors.aiProviderId && (
                        <p
                          id="card-ai-provider-error"
                          className="text-xs text-destructive"
                        >
                          {fieldErrors.aiProviderId}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label>Modelo</Label>
                      <Select
                        value={aiModel}
                        onValueChange={(val) => {
                          if (val) setAiModel(val);
                        }}
                        disabled={!canEdit || aiProviderId === "none"}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>{selectedModelLabel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">
                            Padrão do provedor
                          </SelectItem>
                          {providerModels.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Nível de esforço</Label>
                      <Select
                        value={aiEffort}
                        onValueChange={(val) => {
                          if (val) setAiEffort(val);
                        }}
                        disabled={!canEdit || aiProviderId === "none"}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {EFFORT_LABELS[aiEffort] || aiEffort}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">
                            Padrão do provedor
                          </SelectItem>
                          <SelectItem value="low">Baixo (low)</SelectItem>
                          <SelectItem value="medium">Médio (medium)</SelectItem>
                          <SelectItem value="high">Alto (high)</SelectItem>
                          <SelectItem value="xhigh">
                            Muito Alto (xhigh)
                          </SelectItem>
                          <SelectItem value="max">Máximo (max)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="card-timeout">Timeout (segundos)</Label>
                      <Input
                        id="card-timeout"
                        type="number"
                        min={10}
                        max={3600}
                        value={timeoutSec}
                        onChange={(e) => setTimeoutSec(e.target.value)}
                        disabled={!canEdit}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="card-timeout">Timeout (segundos)</Label>
                      <Input
                        id="card-timeout"
                        type="number"
                        min={10}
                        max={3600}
                        value={timeoutSec}
                        onChange={(e) => setTimeoutSec(e.target.value)}
                        disabled={!canEdit}
                      />
                    </div>
                    <div className="flex items-end">
                      <p className="text-xs text-muted-foreground">
                        No modo <strong>Script Bash Puro</strong> nenhum
                        provedor de IA é acionado.
                      </p>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ABA 4: RECURSOS (CREDENCIAIS, CANAIS & REPOSITÓRIOS) */}
              <TabsContent value="resources" className="mt-4 space-y-5">
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label>Credenciais vinculadas do Hub</Label>
                      <p className="text-xs text-muted-foreground">
                        {selectedCredIds.length} selecionada(s) de {credentials.length} disponível(is)
                      </p>
                    </div>
                    {credentials.length > 0 && (
                      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                        <Select
                          value={credTypeFilter}
                          onValueChange={(val) => setCredTypeFilter(val || "ALL")}
                        >
                          <SelectTrigger
                            className="h-8 w-full text-xs sm:w-64"
                            aria-label="Filtrar credenciais por categoria"
                          >
                            <SelectValue>
                              {credTypeFilter === "ALL"
                                ? "Todas as categorias"
                                : CREDENTIAL_CATEGORY_LABELS[
                                    credTypeFilter as CredentialType
                                  ] || credTypeFilter}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="w-auto min-w-64">
                            <SelectItem value="ALL">
                              Todas as categorias
                            </SelectItem>
                            {credentialCategoryOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="relative w-full sm:w-56">
                          <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                          <Input
                            value={credSearch}
                            onChange={(e) => setCredSearch(e.target.value)}
                            placeholder="Buscar credenciais..."
                            className="h-8 pl-8 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  {credentials.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma credencial cadastrada no Hub ainda.
                    </p>
                  ) : filteredCredentials.length === 0 ? (
                    <div className="flex flex-col items-center gap-1.5 py-3 text-center text-xs text-muted-foreground">
                      <p>Nenhuma credencial corresponde ao filtro selecionado.</p>
                      {(credTypeFilter !== "ALL" || credSearch.trim() !== "") && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setCredTypeFilter("ALL");
                            setCredSearch("");
                          }}
                        >
                          Limpar filtros de busca
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2.5">
                      {filteredCredentials.map((cred) => (
                        <label
                          key={cred.id}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={selectedCredIds.includes(cred.id)}
                              onCheckedChange={(checked) =>
                                toggleCredSelection(cred.id, Boolean(checked))
                              }
                              disabled={!canEdit}
                            />
                            <span className="font-medium">{cred.name}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {cred.type}
                            </Badge>
                          </div>
                          <span className="font-mono text-xs text-muted-foreground">
                            {cred.slug}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label>Canais de notificação vinculados</Label>
                      <p className="text-xs text-muted-foreground">
                        {selectedChannelIds.length} selecionado(s) de {channels.length} disponível(is)
                      </p>
                    </div>
                    {channels.length > 0 && (
                      <div className="relative w-full sm:w-64">
                        <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                        <Input
                          value={channelSearch}
                          onChange={(e) => setChannelSearch(e.target.value)}
                          placeholder="Buscar canais..."
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    )}
                  </div>
                  {channels.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum canal de notificação cadastrado ainda (cadastre em
                      Canais).
                    </p>
                  ) : filteredChannels.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      Nenhum canal corresponde à busca.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2.5">
                      {filteredChannels.map((ch) => (
                        <label
                          key={ch.id}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={selectedChannelIds.includes(ch.id)}
                              onCheckedChange={(checked) =>
                                toggleChannelSelection(ch.id, Boolean(checked))
                              }
                              disabled={!canEdit}
                            />
                            <span className="font-medium">{ch.name}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {ch.type === "MS_TEAMS"
                                ? "Teams"
                                : ch.type === "SMTP"
                                  ? "SMTP"
                                  : "Webhook"}
                            </Badge>
                            {!ch.isEnabled && (
                              <Badge
                                variant="secondary"
                                className="text-[10px]"
                              >
                                Pausado
                              </Badge>
                            )}
                          </div>
                          <span className="font-mono text-xs text-muted-foreground">
                            {ch.slug}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label>Acesso a Repositórios de Código</Label>
                      <p className="text-xs text-muted-foreground">
                        Define quais repositórios clonados no container e nível de permissão o agente terá nesta automação.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Escopo de repositórios</Label>
                      <Select
                        value={repositoryAccessMode}
                        onValueChange={(val) =>
                          setRepositoryAccessMode(val as RepositoryAccessMode)
                        }
                        disabled={!canEdit}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {repositoryAccessMode === "NONE"
                              ? "Nenhum repositório"
                              : repositoryAccessMode === "SELECTED"
                                ? "Repositórios específicos"
                                : "Todos os repositórios baixados"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NONE">Nenhum repositório</SelectItem>
                          <SelectItem value="SELECTED">
                            Repositórios específicos
                          </SelectItem>
                          <SelectItem value="ALL">
                            Todos os repositórios baixados
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {repositoryAccessMode === "ALL" && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">Permissão padrão</Label>
                        <Select
                          value={defaultRepositoryPermission}
                          onValueChange={(val) =>
                            setDefaultRepositoryPermission(
                              val as RepositoryPermission,
                            )
                          }
                          disabled={!canEdit}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {defaultRepositoryPermission === "READ_WRITE"
                                ? "Leitura e Escrita"
                                : "Somente Leitura"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="READ_ONLY">
                              Somente Leitura
                            </SelectItem>
                            <SelectItem value="READ_WRITE">
                              Leitura e Escrita
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  {repositoryAccessMode === "SELECTED" && (
                    <div className="space-y-2">
                      {codeRepos.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Nenhum repositório baixado ainda (adicione na tela Repositórios de Código).
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground">
                              {Object.keys(selectedRepoBindings).length} selecionado(s) de {codeRepos.length} disponível(is)
                            </span>
                            <div className="relative w-full sm:w-64">
                              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                              <Input
                                value={repoSearch}
                                onChange={(e) => setRepoSearch(e.target.value)}
                                placeholder="Buscar repositórios..."
                                className="h-8 pl-8 text-xs"
                              />
                            </div>
                          </div>
                          {filteredCodeRepos.length === 0 ? (
                            <p className="py-3 text-center text-xs text-muted-foreground">
                              Nenhum repositório corresponde à busca.
                            </p>
                          ) : (
                            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2.5">
                              {filteredCodeRepos.map((repo) => {
                                const isChecked = repo.id in selectedRepoBindings;
                                const perm =
                                  selectedRepoBindings[repo.id] ?? "READ_ONLY";
                                return (
                                  <div
                                    key={repo.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
                                  >
                                    <label className="flex cursor-pointer items-center gap-2">
                                      <Checkbox
                                        checked={isChecked}
                                        disabled={!canEdit}
                                        onCheckedChange={(checked) => {
                                          setSelectedRepoBindings((prev) => {
                                            const next = { ...prev };
                                            if (checked) {
                                              next[repo.id] = "READ_ONLY";
                                            } else {
                                              delete next[repo.id];
                                            }
                                            return next;
                                          });
                                        }}
                                      />
                                      <span className="font-medium">
                                        {repo.fullName}
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className="font-mono text-[10px]"
                                      >
                                        {repo.defaultBranch}
                                      </Badge>
                                    </label>

                                    {isChecked && (
                                      <Select
                                        value={perm}
                                        disabled={!canEdit}
                                        onValueChange={(val) =>
                                          setSelectedRepoBindings((prev) => ({
                                            ...prev,
                                            [repo.id]: val as RepositoryPermission,
                                          }))
                                        }
                                      >
                                        <SelectTrigger className="h-7 w-40 text-xs">
                                          <SelectValue>
                                            {perm === "READ_WRITE"
                                              ? "Leitura e Escrita"
                                              : "Somente Leitura"}
                                          </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="READ_ONLY">
                                            Somente Leitura
                                          </SelectItem>
                                          <SelectItem value="READ_WRITE">
                                            Leitura e Escrita
                                          </SelectItem>
                                        </SelectContent>
                                      </Select>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Anexos fixos da Automação */}
                <AttachmentsUploader
                  attachments={selectedAttachments}
                  onChange={setSelectedAttachments}
                  scope="AUTOMATION"
                  disabled={!canEdit}
                  label="Anexos fixos da Automação"
                  description="Arquivos persistidos no container e disponibilizados automaticamente ao agente em todas as execuções desta automação."
                />
              </TabsContent>

              {/* ABA 4: GATILHOS (CRON + WEBHOOK) */}
              <TabsContent value="triggers" className="mt-4 space-y-5">
                {/* Seção Cron */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Clock className="size-4 text-sky-600 dark:text-sky-400" />
                      <div>
                        <div className="text-sm font-medium">Agendamento periódico (Cron)</div>
                        <p className="text-xs text-muted-foreground">
                          Dispara esta automação automaticamente nos dias e horários configurados.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={cronEnabled}
                      onCheckedChange={setCronEnabled}
                      disabled={!canEdit}
                      aria-label="Ativar agendamento Cron"
                    />
                  </div>

                  {cronEnabled && (
                    <CronScheduleBuilder
                      value={cronExpression}
                      timezone={cronTimezone}
                      onChange={setCronExpression}
                      onTimezoneChange={setCronTimezone}
                      disabled={!canEdit}
                    />
                  )}
                </div>

                {/* Seção Webhook de entrada */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Webhook className="size-4 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <div className="text-sm font-medium">Webhook de entrada</div>
                        <p className="text-xs text-muted-foreground">
                          Recebe eventos externos (Uptime Kuma, GitHub Actions, etc.) e injeta o payload automaticamente no prompt.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={webhookEnabled}
                      onCheckedChange={(checked) => {
                        setWebhookEnabled(checked);
                        if (checked && !webhookSlug) {
                          setWebhookSlug(slug || slugify(name));
                        }
                      }}
                      disabled={!canEdit}
                      aria-label="Ativar gatilho por Webhook"
                    />
                  </div>

                  {webhookEnabled && (
                    <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="webhook-slug" className="text-xs">
                          Slug do Webhook
                        </Label>
                        <Input
                          ref={webhookSlugInputRef}
                          id="webhook-slug"
                          name="webhookSlug"
                          value={webhookSlug}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setWebhookSlug(nextVal);
                            const candidate = (nextVal.trim() || slug.trim()).toLowerCase();
                            if (
                              candidate.length >= 2 &&
                              /^[a-z0-9-]+$/.test(candidate)
                            ) {
                              clearFieldErrors("webhookSlug");
                            }
                          }}
                          placeholder={slug || "ex-uptime-kuma-api"}
                          disabled={!canEdit}
                          aria-invalid={Boolean(fieldErrors.webhookSlug)}
                          aria-describedby={
                            fieldErrors.webhookSlug
                              ? "webhook-slug-error webhook-slug-help"
                              : "webhook-slug-help"
                          }
                          className="bg-background font-mono text-xs"
                        />
                        {fieldErrors.webhookSlug && (
                          <p
                            id="webhook-slug-error"
                            className="text-xs text-destructive"
                          >
                            {fieldErrors.webhookSlug}
                          </p>
                        )}
                        <p
                          id="webhook-slug-help"
                          className="text-[11px] text-muted-foreground"
                        >
                          Caso altere este slug, atualize também a URL cadastrada no serviço de origem se estiver utilizando o endereço por slug.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label htmlFor="webhook-ready-url" className="text-xs">
                            URL pronta para configurar na origem
                          </Label>
                          <div className="flex items-center gap-2">
                            <Label
                              htmlFor="webhook-url-use-slug"
                              className="cursor-pointer text-xs font-normal text-muted-foreground"
                            >
                              Exibir com slug
                            </Label>
                            <Switch
                              id="webhook-url-use-slug"
                              checked={webhookUrlUseSlug}
                              onCheckedChange={setWebhookUrlUseSlug}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            id="webhook-ready-url"
                            name="webhookReadyUrl"
                            readOnly
                            value={`${window.location.origin}/api/webhooks/${
                              webhookUrlUseSlug
                                ? (webhookSlug || slug || "slug")
                                    .trim()
                                    .toLowerCase()
                                : editing?.id || draftId
                            }`}
                            className="bg-background font-mono text-xs text-muted-foreground"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label="Copiar URL do webhook"
                            onClick={async () => {
                              const activeIdentifier = webhookUrlUseSlug
                                ? (webhookSlug || slug || "slug")
                                    .trim()
                                    .toLowerCase()
                                : editing?.id || draftId;
                              const url = `${window.location.origin}/api/webhooks/${activeIdentifier}`;
                              const ok = await copyTextToClipboard(url);
                              if (!ok) {
                                toastError("Não foi possível copiar a URL.");
                                return;
                              }
                              if (webhookUrlCopyTimerRef.current) {
                                window.clearTimeout(
                                  webhookUrlCopyTimerRef.current,
                                );
                              }
                              setWebhookUrlCopied(true);
                              webhookUrlCopyTimerRef.current = window.setTimeout(
                                () => setWebhookUrlCopied(false),
                                1800,
                              );
                            }}
                          >
                            {webhookUrlCopied ? (
                              <Check
                                aria-hidden="true"
                                className="size-3.5 text-emerald-600 dark:text-emerald-400"
                              />
                            ) : (
                              <Copy aria-hidden="true" className="size-3.5" />
                            )}
                          </Button>
                          <span role="status" className="sr-only">
                            {webhookUrlCopied ? "URL copiada" : ""}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="webhook-secret" className="text-xs">
                          Segredo de autenticação{" "}
                          {editing?.hasWebhookSecret
                            ? "(já configurado — deixe vazio para manter)"
                            : "(opcional, recomendado)"}
                        </Label>
                        <div className="flex items-center gap-2">
                          <Input
                            id="webhook-secret"
                            value={webhookSecret}
                            onChange={(e) => setWebhookSecret(e.target.value)}
                            placeholder="Clique em Gerar ou digite um token..."
                            disabled={!canEdit}
                            className="bg-background font-mono text-xs"
                          />
                          {canEdit && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const bytes = new Uint8Array(24);
                                crypto.getRandomValues(bytes);
                                const hex = Array.from(bytes)
                                  .map((b) => b.toString(16).padStart(2, "0"))
                                  .join("");
                                setWebhookSecret(`whsec_${hex}`);
                              }}
                            >
                              <RefreshCw className="mr-1.5 size-3.5" />
                              Gerar
                            </Button>
                          )}
                          {webhookSecret && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label="Copiar segredo do webhook"
                              onClick={async () => {
                                const ok =
                                  await copyTextToClipboard(webhookSecret);
                                if (!ok) {
                                  toastError(
                                    "Não foi possível copiar o segredo.",
                                  );
                                  return;
                                }
                                if (webhookSecretCopyTimerRef.current) {
                                  window.clearTimeout(
                                    webhookSecretCopyTimerRef.current,
                                  );
                                }
                                setWebhookSecretCopied(true);
                                webhookSecretCopyTimerRef.current =
                                  window.setTimeout(
                                    () => setWebhookSecretCopied(false),
                                    1800,
                                  );
                              }}
                            >
                              {webhookSecretCopied ? (
                                <Check
                                  aria-hidden="true"
                                  className="size-3.5 text-emerald-600 dark:text-emerald-400"
                                />
                              ) : (
                                <Copy aria-hidden="true" className="size-3.5" />
                              )}
                            </Button>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Aceito via header <code>X-Webhook-Secret</code>, <code>Authorization: Bearer</code>, query <code>?token=...</code> ou assinatura HMAC <code>X-Hub-Signature-256</code>.
                        </p>
                      </div>

                      <div className="space-y-3 border-t pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium leading-none">
                            Filtro determinístico de eventos (opcional — 0 tokens se ignorado)
                          </span>
                          {canEdit && (
                            <WebhookFilterPresetCombobox
                              presets={webhookFilterPresets}
                              onPresetsChange={setWebhookFilterPresets}
                              currentPath={webhookFilterPath}
                              currentEquals={webhookFilterEquals}
                              onApply={(nextPath, nextEquals) => {
                                setWebhookFilterPath(nextPath);
                                setWebhookFilterEquals(nextEquals);
                              }}
                              disabled={!canEdit}
                            />
                          )}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input
                            id="webhook-filter-path"
                            placeholder="Caminho JSON (ex: heartbeat.status)"
                            value={webhookFilterPath}
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            onChange={(e) => setWebhookFilterPath(e.target.value)}
                            disabled={!canEdit}
                            aria-label="Caminho JSON do filtro determinístico"
                            className="bg-background font-mono text-xs"
                          />
                          <Input
                            id="webhook-filter-equals"
                            placeholder="Valor esperado (ex: 0)"
                            value={webhookFilterEquals}
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            onChange={(e) => setWebhookFilterEquals(e.target.value)}
                            disabled={!canEdit}
                            aria-label="Valor esperado do filtro determinístico"
                            className="bg-background font-mono text-xs"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-4 rounded-md border bg-background px-3 py-2.5">
                          <div className="space-y-0.5">
                            <Label
                              htmlFor="webhook-auto-resolve-skipped"
                              className={cn(
                                "text-xs font-medium leading-none",
                                canEdit ? "cursor-pointer" : "cursor-not-allowed",
                              )}
                            >
                              Marcar como resolvida caso o fluxo seja ignorado
                            </Label>
                            <p className="text-[11px] text-muted-foreground">
                              Marca automaticamente execuções ignoradas pelo filtro determinístico como resolvidas na coluna de resolução.
                            </p>
                          </div>
                          <Switch
                            id="webhook-auto-resolve-skipped"
                            checked={webhookAutoResolveSkipped}
                            onCheckedChange={setWebhookAutoResolveSkipped}
                            disabled={!canEdit}
                            aria-label="Marcar como resolvida caso o fluxo seja ignorado"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
              >
                {editing ? "Fechar" : "Cancelar"}
              </Button>
              {canEdit && (
                <Button type="submit" disabled={saving}>
                  <Save className="mr-2 size-4" />
                  {saving
                    ? "Salvando..."
                    : editing
                      ? "Salvar alterações"
                      : "Salvar Automação"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Pré-visualização do Prompt Final */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle>Prompt final enviado ao Agente de IA</DialogTitle>
              <Badge variant={previewIsCustom ? "secondary" : "outline"}>
                {previewIsCustom ? "Modelo personalizado" : "Modelo padrão"}
              </Badge>
            </div>
            <DialogDescription>
              Esta é a composição exata (sem segredos) que será enviada ao
              provedor de IA usando o modelo global definido em Configurações.
            </DialogDescription>
          </DialogHeader>

          <div className="my-2">
            {previewLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Montando pré-visualização...
              </div>
            ) : (
              <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-4 font-mono text-xs leading-relaxed">
                {previewText ||
                  "(Prompt vazio — digite algo na aba Prompt para visualizar.)"}
              </pre>
            )}
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPreviewOpen(false);
                setEditorOpen(false);
                navigate("/settings?tab=prompt");
              }}
            >
              <Settings2 className="mr-1.5 size-4" />
              Editar modelo global em Configurações
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!previewText}
                onClick={handleCopyPreview}
              >
                {previewCopied ? (
                  <>
                    <Check className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 size-3.5" />
                    Copiar
                  </>
                )}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setPreviewOpen(false)}
              >
                Fechar
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Executar Manualmente (Play) */}
      <Dialog
        open={Boolean(playCard)}
        onOpenChange={(open) => !open && setPlayCard(null)}
      >
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={handleRun}>
            <DialogHeader>
              <DialogTitle>Executar: {playCard?.name}</DialogTitle>
              <DialogDescription>
                Confirme os detalhes abaixo e acompanhe a execução em tempo
                real.
              </DialogDescription>
            </DialogHeader>

            {playCard && (
              <div className="my-4 space-y-3">
                <div className="space-y-2 rounded-md border bg-muted/30 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Modo</span>
                    <Badge variant="secondary">
                      {MODE_LABELS[playCard.executionMode]}
                    </Badge>
                  </div>
                  {playCard.executionMode !== "SCRIPT_ONLY" &&
                    playCard.aiProvider && (
                      <div className="flex items-center justify-between gap-4">
                        <span className="shrink-0 text-muted-foreground">
                          Provedor / Modelo
                        </span>
                        <span className="text-right font-medium">
                          {playCard.aiProvider.name} ·{" "}
                          {playCard.aiModel ||
                            playCard.aiProvider.defaultModel ||
                            "padrão"}
                        </span>
                      </div>
                    )}
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Credenciais</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {getCardCredentialNames(playCard).length === 0 ? (
                        <span className="text-muted-foreground">Nenhuma</span>
                      ) : (
                        getCardCredentialNames(playCard).map((c) => (
                          <Badge
                            key={c.id}
                            variant="outline"
                            className="text-[10px]"
                          >
                            {c.name}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Repositórios</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {!playCard.repositoryAccessMode ||
                      playCard.repositoryAccessMode === "NONE" ? (
                        <span className="text-muted-foreground">Nenhum</span>
                      ) : playCard.repositoryAccessMode === "ALL" ? (
                        <Badge variant="outline" className="text-[10px]">
                          Todos ({codeRepos.length}) ·{" "}
                          {playCard.defaultRepositoryPermission === "READ_WRITE"
                            ? "Leitura e Escrita"
                            : "Somente Leitura"}
                        </Badge>
                      ) : (playCard.repositoryBindings?.length || 0) === 0 ? (
                        <span className="text-muted-foreground">Nenhum</span>
                      ) : (
                        playCard.repositoryBindings!.map((binding) => {
                          const repo = codeRepos.find(
                            (r) => r.id === binding.repositoryId,
                          );
                          return (
                            <Badge
                              key={binding.repositoryId}
                              variant="outline"
                              className="text-[10px]"
                            >
                              {repo ? repo.fullName : binding.repositoryId.slice(0, 8)}
                              {binding.permission === "READ_WRITE" ? " (R/W)" : ""}
                            </Badge>
                          );
                        })
                      )}
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Canais</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {getCardChannelNames(playCard).length === 0 ? (
                        <span className="text-muted-foreground">Nenhum</span>
                      ) : (
                        getCardChannelNames(playCard).map((ch) => (
                          <Badge
                            key={ch.id}
                            variant="outline"
                            className="text-[10px]"
                          >
                            {ch.name}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Anexos fixos</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {!playCard.attachments || playCard.attachments.length === 0 ? (
                        <span className="text-muted-foreground">Nenhum</span>
                      ) : (
                        playCard.attachments.map((att) => (
                          <Badge
                            key={att.id}
                            variant="outline"
                            className="gap-1 text-[10px]"
                          >
                            <Paperclip className="size-2.5" />
                            {att.filename}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Artefatos</span>
                    {playCard.artifactsEnabled ? (
                      <Badge
                        variant="outline"
                        className="gap-1 text-[10px] text-violet-700 dark:text-violet-400"
                      >
                        {playCard.artifactsPublicByDefault ? (
                          <>
                            <Globe className="size-3" />
                            Habilitado (Público)
                          </>
                        ) : (
                          <>
                            <FileText className="size-3" />
                            Habilitado (Privado)
                          </>
                        )}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">Desativado</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="shrink-0 text-muted-foreground">Timeout</span>
                    <span className="font-medium">{playCard.timeoutSec}s</span>
                  </div>
                </div>

                {playCard.argsSchema && playCard.argsSchema.length > 0 && (
                  <div className="space-y-3">
                    {playCard.argsSchema.map((arg) => (
                      <div key={arg.name} className="space-y-1.5">
                        <Label htmlFor={`play-${arg.name}`}>
                          {arg.label} {arg.required ? "*" : ""}
                        </Label>
                        {arg.type === "textarea" ? (
                          <Textarea
                            id={`play-${arg.name}`}
                            placeholder={arg.placeholder}
                            value={playArgs[arg.name] ?? ""}
                            onChange={(e) =>
                              setPlayArgs((prev) => ({
                                ...prev,
                                [arg.name]: e.target.value,
                              }))
                            }
                            required={arg.required}
                          />
                        ) : (
                          <Input
                            id={`play-${arg.name}`}
                            type={arg.type === "number" ? "number" : "text"}
                            placeholder={arg.placeholder}
                            value={playArgs[arg.name] ?? ""}
                            onChange={(e) =>
                              setPlayArgs((prev) => ({
                                ...prev,
                                [arg.name]: e.target.value,
                              }))
                            }
                            required={arg.required}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <AttachmentsUploader
                  attachments={playAttachments}
                  onChange={setPlayAttachments}
                  scope="EXECUTION"
                  deleteFromServerOnRemove
                  compact
                  label="Anexos adicionais para esta execução (opcional)"
                  description="Arquivos extras enviados apenas para este disparo manual."
                />
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPlayCard(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={running}>
                <Play className="mr-2 size-4" />
                {running ? "Iniciando..." : "Executar agora"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
