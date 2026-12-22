import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  LayoutGrid,
  Loader2,
  MessageSquare,
  Plus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { ChannelCatalogDialog } from "@/components/channel-catalog-dialog";
import { ChannelIntegrationIcon } from "@/lib/channel-catalog";
import { BulkDeleteActionsMenu } from "@/components/bulk-actions-menu";
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from "@/components/data-list-toolbar";
import { hasActiveFilters } from "@/lib/list-filters";
import { LoadingState } from "@/components/loading-state";
import { TablePaginationBar } from "@/components/table-pagination-bar";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  Select,
  SelectContent,
  SelectItem,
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
import {
  api,
  type ChannelTypeSchema,
  type NotificationChannelItem,
  type NotificationChannelType,
} from "@/lib/api";

const CHANNEL_TYPE_LABELS: Record<NotificationChannelType, string> = {
  MS_TEAMS: "Microsoft Teams",
  GENERIC_WEBHOOK: "Webhook Genérico",
  SMTP: "E-mail (SMTP)",
};

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

function renderChannelTypeBadge(type: NotificationChannelType) {
  return (
    <div className="inline-flex items-center gap-2">
      <ChannelIntegrationIcon type={type} className="size-5 shrink-0" />
      <Badge variant="outline">{CHANNEL_TYPE_LABELS[type] || type}</Badge>
    </div>
  );
}

function renderChannelIcon() {
  return (
    <MessageSquare className="size-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
  );
}

export function ChannelsPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "ADMIN" || user?.role === "OPERATOR";

  const [schemas, setSchemas] = useState<ChannelTypeSchema[]>([]);
  const [items, setItems] = useState<NotificationChannelItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [viewMode, setViewMode] = useViewMode("channels", "table");
  const [loading, setLoading] = useState(true);
  const {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    page,
    setPage,
    perPage,
    setPerPage,
  } = usePersistedListFilters("channels");

  // Modal do catálogo de canais
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogFromForm, setCatalogFromForm] = useState(false);

  // Modal criar/editar + teste
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<NotificationChannelItem | null>(null);
  const [modalTab, setModalTab] = useState<"config" | "test">("config");
  const [formType, setFormType] = useState<NotificationChannelType>("MS_TEAMS");
  const [formName, setFormName] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [formEnabled, setFormEnabled] = useState(true);
  const [formFields, setFormFields] = useState<Record<string, string | string[]>>({});
  const [saving, setSaving] = useState(false);

  // Teste de envio dentro do modal
  const [testMessage, setTestMessage] = useState(
    "Mensagem de teste enviada pelo **Trigger Ops**. Canal configurado com sucesso!",
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    httpStatus: number | null;
    message: string;
    testedAt: string;
  } | null>(null);

  const loadSchemas = async () => {
    try {
      const schemaList = await api.getChannelTypes();
      setSchemas(schemaList);
    } catch {
      // silencioso
    }
  };

  const loadChannels = async () => {
    setLoading(true);
    try {
      const channelRes = await api.listChannels({
        type: filterValues.type || undefined,
        status: filterValues.status || undefined,
        search: search.trim() || undefined,
        page,
        perPage,
      });
      setItems(channelRes.items);
      setTotalItems(channelRes.total);
      setTotalPages(channelRes.totalPages);
      if (channelRes.page !== page) {
        setPage(channelRes.page);
      }
      return channelRes.items;
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao carregar canais.",
      );
      return [];
    } finally {
      setLoading(false);
    }
  };

  const loadData = async () => {
    const [channelList] = await Promise.all([loadChannels(), loadSchemas()]);
    return channelList;
  };

  useEffect(() => {
    void loadSchemas();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadChannels();
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filterValues, page, perPage]);

  const activeSchema = schemas.find((s) => s.type === formType);

  const filterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: "type",
        label: "Tipo",
        allLabel: "Todos os tipos",
        options:
          schemas.length > 0
            ? schemas.map((s) => ({
                value: s.type,
                label: CHANNEL_TYPE_LABELS[s.type] || s.label,
              }))
            : (
                Object.entries(CHANNEL_TYPE_LABELS) as Array<
                  [NotificationChannelType, string]
                >
              ).map(([value, label]) => ({ value, label })),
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
    ],
    [schemas],
  );

  const filteredItems = items;

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues));
  const visibleIds = useMemo(
    () => filteredItems.map((item) => item.id),
    [filteredItems],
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
  } = useRowSelection(visibleIds, "channels");

  const buildDefaultFields = (
    type: NotificationChannelType,
  ): Record<string, string | string[]> => {
    const schema = schemas.find((s) => s.type === type);
    const defaults: Record<string, string | string[]> = {};
    for (const field of schema?.fields || []) {
      if (field.defaultValue !== undefined) {
        defaults[field.name] = Array.isArray(field.defaultValue)
          ? [...field.defaultValue]
          : field.defaultValue;
      }
    }
    if (type === "MS_TEAMS" && !defaults.mode) {
      defaults.mode = "WORKFLOW_ADAPTIVE_CARD";
    }
    return defaults;
  };

  const openCreate = () => {
    setEditing(null);
    setModalTab("config");
    setFormType("MS_TEAMS");
    setFormName("");
    setFormSlug("");
    setSlugTouched(false);
    setFormEnabled(true);
    setFormFields(buildDefaultFields("MS_TEAMS"));
    setTestResult(null);
    setCatalogFromForm(false);
    setCatalogOpen(true);
  };

  const openCatalogFromForm = () => {
    setDialogOpen(false);
    setCatalogFromForm(true);
    setCatalogOpen(true);
  };

  const handleSelectChannelFromCatalog = (type: NotificationChannelType) => {
    setCatalogOpen(false);
    setEditing(null);
    setModalTab("config");
    if (catalogFromForm) {
      if (type !== formType) {
        setFormType(type);
        setFormFields(buildDefaultFields(type));
      }
    } else {
      setFormType(type);
      setFormName("");
      setFormSlug("");
      setSlugTouched(false);
      setFormEnabled(true);
      setFormFields(buildDefaultFields(type));
    }
    setTestResult(null);
    setCatalogFromForm(false);
    setDialogOpen(true);
  };

  const openChannelModal = (
    item: NotificationChannelItem,
    initialTab: "config" | "test" = "config",
  ) => {
    setEditing(item);
    setModalTab(initialTab);
    setFormType(item.type);
    setFormName(item.name);
    setFormSlug(item.slug);
    setSlugTouched(true);
    setFormEnabled(item.isEnabled);
    const initial: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(item.templateConfig || {})) {
      if (Array.isArray(v)) {
        initial[k] = v.map(String);
      } else {
        initial[k] = String(v ?? "");
      }
    }
    setFormFields(initial);
    setTestResult(null);
    setDialogOpen(true);
  };

  const handleNameChange = (nextName: string) => {
    setFormName(nextName);
    if (!editing && !slugTouched) {
      setFormSlug(slugify(nextName));
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSchema) return;
    setSaving(true);

    const templateConfig: Record<string, unknown> = {};
    const secrets: Record<string, unknown> = {};

    for (const field of activeSchema.fields) {
      if (field.inputType === "checkbox-group") {
        const raw = formFields[field.name];
        const values = Array.isArray(raw)
          ? raw
          : Array.isArray(field.defaultValue)
            ? [...field.defaultValue]
            : [];
        templateConfig[field.name] = values;
        continue;
      }

      const raw = formFields[field.name] ?? field.defaultValue ?? "";
      const val = typeof raw === "string" ? raw : "";
      if (field.isSecret) {
        if (val.trim() !== "") secrets[field.name] = val.trim();
      } else {
        templateConfig[field.name] = val;
      }
    }

    try {
      if (editing) {
        const updated = await api.updateChannel(editing.id, {
          slug: formSlug.trim().toLowerCase(),
          name: formName.trim(),
          isEnabled: formEnabled,
          templateConfig,
          secrets: Object.keys(secrets).length > 0 ? secrets : undefined,
        });
        await loadData();
        setEditing(updated);
        toastSuccess("Canal atualizado com sucesso.");
      } else {
        await api.createChannel({
          slug: formSlug.trim().toLowerCase(),
          name: formName.trim(),
          type: formType,
          isEnabled: formEnabled,
          templateConfig,
          secrets,
        });
        setDialogOpen(false);
        await loadData();
        toastSuccess("Canal criado com sucesso.");
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Erro ao salvar canal.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (item: NotificationChannelItem) => {
    try {
      await api.updateChannel(item.id, { isEnabled: !item.isEnabled });
      await loadData();
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao alterar status do canal.",
      );
    }
  };

  const handleTest = async () => {
    if (!editing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testChannel(editing.id, testMessage);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        httpStatus: null,
        message:
          err instanceof Error
            ? err.message
            : "Falha ao enviar mensagem de teste.",
        testedAt: new Date().toISOString(),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteChannel(id);
      removeSelected(id);
      if (editing?.id === id) {
        setDialogOpen(false);
        setEditing(null);
      }
      await loadData();
      toastSuccess("Canal removido com sucesso.");
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Erro ao remover canal.",
      );
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    const targetIds = [...selectedIds];
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteChannel(id)),
    );
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === "fulfilled",
    );
    const failedCount = targetIds.length - succeededIds.length;

    if (succeededIds.length > 0) {
      removeManySelected(succeededIds);
      if (editing && succeededIds.includes(editing.id)) {
        setDialogOpen(false);
        setEditing(null);
      }
      await loadData();
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? "1 canal removido com sucesso."
          : `${succeededIds.length} canais removidos com sucesso.`,
      );
    } else {
      toastError(
        `Não foi possível remover ${failedCount} de ${targetIds.length} canal(is).`,
      );
    }
  };

  const currentTeamsMode =
    typeof formFields.mode === "string" && formFields.mode
      ? formFields.mode
      : "WORKFLOW_ADAPTIVE_CARD";

  const visibleFields = (activeSchema?.fields || []).filter((field) => {
    if (
      formType === "MS_TEAMS" &&
      field.name === "customPayloadTemplate" &&
      currentTeamsMode !== "CUSTOM_JSON"
    ) {
      return false;
    }
    if (
      formType === "MS_TEAMS" &&
      field.name === "headerFields" &&
      currentTeamsMode !== "WORKFLOW_ADAPTIVE_CARD"
    ) {
      return false;
    }
    return true;
  });

  const renderFields = (isEditing: boolean) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {visibleFields.map((field) => {
        const rawVal = formFields[field.name];
        const colClass = field.colSpan === 1 ? "" : "sm:col-span-2";

        if (field.inputType === "checkbox-group" && field.options) {
          const selectedValues = Array.isArray(rawVal)
            ? rawVal
            : Array.isArray(field.defaultValue)
              ? field.defaultValue
              : [];

          const toggleOption = (optionValue: string, checked: boolean) => {
            setFormFields((prev) => {
              const current = Array.isArray(prev[field.name])
                ? (prev[field.name] as string[])
                : Array.isArray(field.defaultValue)
                  ? [...field.defaultValue]
                  : [];
              const next = checked
                ? Array.from(new Set([...current, optionValue]))
                : current.filter((v) => v !== optionValue);
              return { ...prev, [field.name]: next };
            });
          };

          return (
            <div key={field.name} className={`space-y-1.5 ${colClass}`}>
              <Label>{field.label}</Label>
              <div className="grid grid-cols-2 gap-2 rounded-md border p-2.5 sm:grid-cols-4">
                {field.options.map((opt) => (
                  <label
                    key={opt.value}
                    className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={selectedValues.includes(opt.value)}
                      onCheckedChange={(checked) =>
                        toggleOption(opt.value, Boolean(checked))
                      }
                      disabled={!canEdit}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
              {field.helpText && (
                <p className="text-[11px] text-muted-foreground">
                  {field.helpText}
                </p>
              )}
            </div>
          );
        }

        const currentVal =
          typeof rawVal === "string"
            ? rawVal
            : typeof field.defaultValue === "string"
              ? field.defaultValue
              : "";
        return (
          <div key={field.name} className={`space-y-1.5 ${colClass}`}>
            <Label htmlFor={`ch-field-${field.name}`}>
              {field.label}
              {isEditing && field.isSecret
                ? " (deixe vazio para manter atual)"
                : ""}
            </Label>

            {field.inputType === "select" && field.options ? (
              <Select
                value={currentVal}
                onValueChange={(val) => {
                  if (val)
                    setFormFields((prev) => ({ ...prev, [field.name]: val }));
                }}
                disabled={!canEdit}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {field.options.find((o) => o.value === currentVal)?.label ||
                      currentVal}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {field.options.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : field.inputType === "textarea" ? (
              <Textarea
                id={`ch-field-${field.name}`}
                placeholder={field.placeholder}
                value={currentVal}
                onChange={(e) =>
                  setFormFields((prev) => ({
                    ...prev,
                    [field.name]: e.target.value,
                  }))
                }
                disabled={!canEdit}
                required={field.required && (!isEditing || !field.isSecret)}
                className="font-mono text-xs"
                rows={field.name === "to" ? 2 : 5}
              />
            ) : (
              <Input
                id={`ch-field-${field.name}`}
                type={field.inputType}
                placeholder={field.placeholder}
                value={currentVal}
                onChange={(e) =>
                  setFormFields((prev) => ({
                    ...prev,
                    [field.name]: e.target.value,
                  }))
                }
                disabled={!canEdit}
                required={field.required && (!isEditing || !field.isSecret)}
              />
            )}

            {field.helpText && (
              <p className="text-[11px] text-muted-foreground">
                {field.helpText}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Canais de Notificação
          </h1>
          <p className="text-sm text-muted-foreground">
            Cadastre destinos extensíveis para receber os relatórios das
            execuções.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          {canEdit && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-2 size-4" />
              Novo Canal
            </Button>
          )}
        </div>
      </div>

      <DataListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome ou slug..."
        filters={filterDefinitions}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        selectedCount={selectedCount}
        onClearSelection={clearSelection}
        toolbarActions={
          canEdit ? (
            <BulkDeleteActionsMenu
              selectedCount={selectedCount}
              singularLabel="canal"
              pluralLabel="canais"
              gender="m"
              confirmDescription={
                selectedCount === 1
                  ? "O canal selecionado será removido das listagens e não receberá novas notificações."
                  : `Os ${selectedCount} canais selecionados serão removidos das listagens e não receberão novas notificações.`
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
              Canais cadastrados ({totalItems.toLocaleString("pt-BR")})
            </CardTitle>
            <CardDescription>
              Clique em um canal para editar parâmetros, rotacionar URLs ou
              enviar uma mensagem de teste.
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
                      disabled={loading || filteredItems.length === 0}
                      aria-label="Selecionar todos os canais listados"
                    />
                  </TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Slug</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Ativo</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : filteredItems.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      {isFiltering
                        ? "Nenhum canal encontrado para a busca ou filtros aplicados."
                        : "Nenhum canal cadastrado ainda."}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItems.map((item) => (
                    <TableRow
                      key={item.id}
                      data-state={isSelected(item.id) ? "selected" : undefined}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => openChannelModal(item, "config")}
                    >
                      <TableCell
                        className="w-10"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={isSelected(item.id)}
                          onCheckedChange={(checked) =>
                            toggleOne(item.id, Boolean(checked))
                          }
                          aria-label={`Selecionar canal ${item.name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {renderChannelIcon()}
                          <span>{item.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {item.slug}
                      </TableCell>
                      <TableCell>{renderChannelTypeBadge(item.type)}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        {canEdit ? (
                          <Switch
                            checked={item.isEnabled}
                            onCheckedChange={() => handleToggleEnabled(item)}
                            aria-label="Ativar ou pausar canal"
                          />
                        ) : (
                          <Badge
                            variant={item.isEnabled ? "secondary" : "outline"}
                          >
                            {item.isEnabled ? "Ativo" : "Pausado"}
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
                              onClick={() => openChannelModal(item, "test")}
                            >
                              <Send className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                              Testar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            onClick={() => openChannelModal(item, "config")}
                          >
                            Configurar
                          </Button>
                          {canEdit && (
                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Remover canal"
                                    title="Remover canal"
                                  >
                                    <Trash2 className="size-4 text-destructive" />
                                  </Button>
                                }
                              />
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Remover canal?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    O canal <strong>{item.name}</strong> será removido das listagens e não receberá novas notificações.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDelete(item.id)}>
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
              total={totalItems}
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
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {isFiltering
              ? "Nenhum canal encontrado para a busca ou filtros aplicados."
              : "Nenhum canal cadastrado ainda."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => (
            <Card
              key={item.id}
              className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                isSelected(item.id) ? "ring-2 ring-primary/40" : ""
              }`}
              onClick={() => openChannelModal(item, "config")}
            >
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={isSelected(item.id)}
                        onCheckedChange={(checked) =>
                          toggleOne(item.id, Boolean(checked))
                        }
                        aria-label={`Selecionar canal ${item.name}`}
                      />
                    </div>
                    {renderChannelIcon()}
                    <CardTitle className="text-base">{item.name}</CardTitle>
                  </div>
                  {canEdit && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={item.isEnabled}
                        onCheckedChange={() => handleToggleEnabled(item)}
                        aria-label="Ativar ou pausar canal"
                      />
                    </div>
                  )}
                </div>
                <CardDescription className="font-mono text-xs">
                  {item.slug}
                </CardDescription>
              </CardHeader>

              <CardContent>{renderChannelTypeBadge(item.type)}</CardContent>

              <CardFooter
                className="flex items-center justify-between gap-2 border-t pt-4"
                onClick={(e) => e.stopPropagation()}
              >
                {canEdit ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openChannelModal(item, "test")}
                  >
                    <Send className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                    Testar
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => openChannelModal(item, "config")}
                  >
                    Configurar
                  </Button>
                  {canEdit && (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Remover canal"
                            title="Remover canal"
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover canal?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O canal <strong>{item.name}</strong> será removido das listagens e não receberá novas notificações.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(item.id)}>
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

      {viewMode !== "table" && filteredItems.length > 0 && (
        <TablePaginationBar
          total={totalItems}
          page={page}
          perPage={perPage}
          totalPages={totalPages}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
          disabled={loading}
        />
      )}

      {/* Modal Catálogo de Canais */}
      <ChannelCatalogDialog
        open={catalogOpen}
        onOpenChange={(nextOpen) => {
          setCatalogOpen(nextOpen);
          if (!nextOpen && catalogFromForm) {
            setCatalogFromForm(false);
            setDialogOpen(true);
          }
        }}
        schemas={schemas}
        selectedType={catalogFromForm ? formType : null}
        onSelectType={handleSelectChannelFromCatalog}
      />

      {/* Modal Criar / Configurar / Testar Canal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <div className="flex items-center gap-2.5">
                <ChannelIntegrationIcon
                  type={editing ? editing.type : formType}
                  className="size-4"
                  wrapperClassName="size-8 rounded-lg"
                />
                <DialogTitle>
                  {editing ? editing.name : "Novo Canal de Notificação"}
                </DialogTitle>
              </div>
              {editing && (
                <Badge variant={editing.isEnabled ? "secondary" : "outline"}>
                  {editing.isEnabled ? "Ativo" : "Pausado"}
                </Badge>
              )}
            </div>
            <DialogDescription>
              {editing
                ? `${CHANNEL_TYPE_LABELS[editing.type] || editing.type} · ${editing.slug}`
                : activeSchema?.description ||
                  "Configure um destino para notificações."}
            </DialogDescription>
          </DialogHeader>

          {editing ? (
            <Tabs
              value={modalTab}
              onValueChange={(v) => setModalTab(v as "config" | "test")}
              className="space-y-4"
            >
              <TabsList className="w-full md:grid md:grid-cols-2">
                <TabsTrigger value="config">Configurações</TabsTrigger>
                <TabsTrigger value="test">Testar Envio</TabsTrigger>
              </TabsList>

              <TabsContent value="config">
                <form onSubmit={handleSave} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ch-name">Nome</Label>
                      <Input
                        id="ch-name"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        disabled={!canEdit}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ch-slug">Slug único</Label>
                      <Input
                        id="ch-slug"
                        value={formSlug}
                        onChange={(e) => setFormSlug(e.target.value)}
                        disabled={!canEdit}
                        required
                      />
                    </div>
                  </div>

                  {renderFields(true)}

                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDialogOpen(false)}
                    >
                      Fechar
                    </Button>
                    {canEdit && (
                      <Button type="submit" disabled={saving}>
                        <Save className="mr-2 size-4" />
                        {saving ? "Salvando..." : "Salvar alterações"}
                      </Button>
                    )}
                  </DialogFooter>
                </form>
              </TabsContent>

              <TabsContent value="test" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Dispara uma mensagem real para este canal utilizando as
                  credenciais criptografadas salvas no cofre.
                </p>

                <div className="space-y-1.5">
                  <Label htmlFor="ch-test-msg">Mensagem de teste</Label>
                  <Textarea
                    id="ch-test-msg"
                    value={testMessage}
                    onChange={(e) => setTestMessage(e.target.value)}
                    rows={3}
                  />
                </div>

                <Button
                  type="button"
                  className="w-full"
                  disabled={!canEdit || testing}
                  onClick={handleTest}
                >
                  {testing ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Send className="mr-2 size-4" />
                  )}
                  {testing ? "Enviando teste..." : "Enviar mensagem de teste"}
                </Button>

                {testResult && (
                  <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        variant={testResult.ok ? "secondary" : "destructive"}
                        className={
                          testResult.ok
                            ? "text-emerald-700 dark:text-emerald-400"
                            : ""
                        }
                      >
                        {testResult.ok
                          ? "Entrega confirmada"
                          : "Falha no envio"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {new Date(testResult.testedAt).toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed">
                      {testResult.message}
                    </pre>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Tipo de canal</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="h-auto px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                    onClick={openCatalogFromForm}
                  >
                    <LayoutGrid className="mr-1.5 size-3.5" aria-hidden="true" />
                    Ver todos os canais
                  </Button>
                </div>
                <Select
                  value={formType}
                  onValueChange={(val) => {
                    if (val) {
                      const nextType = val as NotificationChannelType;
                      setFormType(nextType);
                      setFormFields(buildDefaultFields(nextType));
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {CHANNEL_TYPE_LABELS[formType] || formType}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {schemas.map((s) => (
                      <SelectItem key={s.type} value={s.type}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ch-name">Nome</Label>
                  <Input
                    id="ch-name"
                    placeholder="Ex: Teams — Notificações Ops"
                    value={formName}
                    onChange={(e) => handleNameChange(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ch-slug">Slug único</Label>
                  <Input
                    id="ch-slug"
                    placeholder="Ex: teams-notificacoes-ops"
                    value={formSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setFormSlug(e.target.value);
                    }}
                    required
                  />
                </div>
              </div>

              {renderFields(false)}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                  <Save className="mr-2 size-4" />
                  {saving ? "Salvando..." : "Salvar canal"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
