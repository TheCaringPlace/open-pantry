import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-preact";
import {
  maxOrderForms,
  orderFormsVersionSchema,
  resolveCustomField,
  type CustomFieldDefinition,
  type OrderFormsVersion,
  type OrderForm,
} from "@thecaringplace/open-pantry-contracts";
import { Button, Notice, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { FieldEditor } from "../fields/FieldCatalogPage.js";
import { getOrderForms, saveOrderForms } from "./api.js";
import { OrderField, orderInputClass } from "./order-fields.js";

export default function OrderFormsPage() {
  const queryClient = useQueryClient();
  const queryKey = ["order-forms"];
  const settings = useQuery({ queryKey, queryFn: getOrderForms });
  const [editor, setEditor] = useState<{ base: OrderFormsVersion; form: OrderForm }>();
  const [categoryToAdd, setCategoryToAdd] = useState("");
  const [validationError, setValidationError] = useState("");
  const [newFieldKey, setNewFieldKey] = useState<string>();
  const form = editor?.form;
  const heading = useRef<HTMLHeadingElement>(null);
  const addFieldButton = useRef<HTMLButtonElement>(null);
  const editorOpenedRef = useRef(false);
  const editingId = form?.id;
  const categories = settings.data?.categories ?? [];
  const facilities = settings.data?.facilities ?? [];
  const services = settings.data?.services ?? [];
  const serviceNames = new Map(services.map(({ id, name }) => [id, name]));
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const availableCategories = categories.filter(({ id }) => !form?.categoryIds.includes(id));
  const save = useMutation({
    mutationFn: saveOrderForms,
    onSuccess: (value) => {
      queryClient.setQueryData(queryKey, value);
      void queryClient.invalidateQueries({ queryKey: ["order-setup"] });
      setEditor(undefined);
    },
  });

  useEffect(() => {
    if (editorOpenedRef.current) {
      heading.current?.focus();
    }
  }, [editingId]);

  function openEditor(next: OrderForm) {
    if (!settings.data) {
      return;
    }
    editorOpenedRef.current = true;
    setEditor({ base: settings.data, form: next });
    setCategoryToAdd("");
    setValidationError("");
    setNewFieldKey(undefined);
    save.reset();
  }

  function editForm(next: OrderForm) {
    setEditor((current) => current && { ...current, form: next });
    setValidationError("");
    save.reset();
  }

  function submitForms(base: OrderFormsVersion, forms: OrderForm[]) {
    const result = orderFormsVersionSchema.safeParse({ revision: base.revision, forms });
    if (result.success) {
      save.mutate(result.data);
    } else {
      setValidationError(result.error.issues[0]?.message ?? "Check the order forms.");
    }
  }

  function moveCategory(index: number, offset: number) {
    if (!form) {
      return;
    }
    const categoryIds = [...form.categoryIds];
    const [category] = categoryIds.splice(index, 1);
    if (category) {
      categoryIds.splice(index + offset, 0, category);
      editForm({ ...form, categoryIds });
    }
  }

  function addCategories(draft: OrderForm, ids: string[]) {
    editForm({ ...draft, categoryIds: [...draft.categoryIds, ...ids] });
    setCategoryToAdd("");
  }

  function addField(draft: OrderForm) {
    const key = `field_${crypto.randomUUID().replaceAll("-", "")}`;
    const field: CustomFieldDefinition = { key, label: "", fieldType: "text", options: [] };
    editForm({ ...draft, customFields: [...(draft.customFields ?? []), field] });
    setNewFieldKey(key);
  }

  function updateField(draft: OrderForm, field: CustomFieldDefinition) {
    editForm({
      ...draft,
      customFields:
        draft.customFields?.map((entry) => (entry.key === field.key ? field : entry)) ?? [],
    });
  }

  return (
    <>
      <PageHeading title="Order forms" />
      {settings.isPending && <output>Loading order forms…</output>}
      {settings.error && <ErrorNotice error={settings.error} />}
      {settings.data && !editor && (
        <section class="max-w-7xl space-y-4" aria-label="Manage order forms">
          <div class="flex flex-wrap justify-end gap-3">
            <Button
              type="button"
              disabled={save.isPending || settings.data.forms.length >= maxOrderForms}
              onClick={() =>
                openEditor({
                  id: crypto.randomUUID(),
                  name: "",
                  serviceId: "",
                  categoryIds: [],
                  facilityIds: [],
                })
              }
            >
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Add order form
            </Button>
          </div>
          {save.isSuccess && <Notice>Order forms saved.</Notice>}
          {save.error && <ErrorNotice error={save.error} />}
          {settings.data.forms.length === 0 && (
            <Notice>Add an order form and assign it to the locations that should use it.</Notice>
          )}
          {settings.data.forms.length > 0 && (
            <Table>
              <caption class="sr-only">Order forms</caption>
              <TableHead>
                <tr>
                  <TH scope="col">Form name</TH>
                  <TH scope="col">Primary service</TH>
                  <TH scope="col">Categories</TH>
                  <TH scope="col">Locations</TH>
                  <TH scope="col" class="text-right">
                    Manage
                  </TH>
                </tr>
              </TableHead>
              <tbody class="divide-y divide-slate-200">
                {settings.data.forms.map((entry) => (
                  <tr key={entry.id}>
                    <th scope="row" class="break-words px-4 py-3 font-semibold">
                      {entry.name}
                    </th>
                    <td class="px-4 py-3">{serviceNames.get(entry.serviceId) ?? "Unavailable"}</td>
                    <td class="px-4 py-3 tabular-nums">{entry.categoryIds.length}</td>
                    <td class="px-4 py-3">
                      {facilities
                        .filter(({ id }) => entry.facilityIds.includes(id))
                        .map(({ name }) => name)
                        .join(", ") || "None assigned"}
                    </td>
                    <td class="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon"
                        disabled={save.isPending}
                        aria-label={`Edit ${entry.name}`}
                        title={`Edit ${entry.name}`}
                        onClick={() => openEditor(entry)}
                      >
                        <Pencil aria-hidden="true" size={16} />
                      </Button>
                      <Button
                        type="button"
                        variant="danger-text"
                        size="icon"
                        disabled={save.isPending}
                        aria-label={`Delete ${entry.name}`}
                        title={`Delete ${entry.name}`}
                        onClick={() => {
                          const base = settings.data;
                          const isLastAtLocation = entry.facilityIds.some(
                            (locationId) =>
                              !base.forms.some(
                                (other) =>
                                  other.id !== entry.id && other.facilityIds.includes(locationId),
                              ),
                          );
                          const warning = isLastAtLocation
                            ? " Locations without another form will stop taking orders."
                            : "";
                          if (window.confirm(`Delete the order form “${entry.name}”?${warning}`)) {
                            heading.current?.focus();
                            submitForms(
                              base,
                              base.forms.filter(({ id }) => id !== entry.id),
                            );
                          }
                        }}
                      >
                        <Trash2 aria-hidden="true" size={16} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>
      )}
      {editor && form && (
        <div class="max-w-7xl space-y-4">
          <form
            id="edit-order-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (save.isPending) {
                return;
              }
              const exists = editor.base.forms.some(({ id }) => id === form.id);
              submitForms(
                editor.base,
                exists
                  ? editor.base.forms.map((entry) => (entry.id === form.id ? form : entry))
                  : [...editor.base.forms, form],
              );
            }}
          >
            <fieldset class="min-w-0 space-y-4" disabled={save.isPending}>
              <AdminCard class="space-y-4" aria-labelledby="facility-forms-heading">
                <div>
                  <h2
                    id="facility-forms-heading"
                    ref={heading}
                    tabIndex={-1}
                    class="text-xl font-semibold"
                  >
                    {editor.base.forms.some(({ id }) => id === form.id)
                      ? "Edit order form"
                      : "Add order form"}
                  </h2>
                  <p class="text-sm text-slate-600">
                    Arrange categories in the order they should appear when taking an order.
                  </p>
                </div>
                <OrderField label="Form name">
                  <input
                    class={orderInputClass}
                    maxLength={120}
                    required
                    value={form.name}
                    onInput={(event) => editForm({ ...form, name: event.currentTarget.value })}
                  />
                </OrderField>
                <OrderField label="Primary service">
                  <select
                    class={orderInputClass}
                    required
                    value={serviceNames.has(form.serviceId) ? form.serviceId : ""}
                    onChange={(event) =>
                      editForm({ ...form, serviceId: event.currentTarget.value })
                    }
                  >
                    <option value="">Choose an active service</option>
                    {services.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </OrderField>
                <p class="text-sm text-slate-600">
                  {services.length
                    ? "Completing an order records one administration of this service."
                    : "Create or activate a service before saving this form."}
                </p>
                <fieldset class="space-y-2">
                  <legend class="font-semibold">Locations</legend>
                  <p class="text-sm text-slate-600">
                    Select the locations where this form can be used.
                  </p>
                  {facilities.map(({ id, name }) => (
                    <label key={id} class="flex min-h-9 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.facilityIds.includes(id)}
                        onChange={(event) =>
                          editForm({
                            ...form,
                            facilityIds: event.currentTarget.checked
                              ? [...form.facilityIds, id]
                              : form.facilityIds.filter((selected) => selected !== id),
                          })
                        }
                      />
                      {name}
                    </label>
                  ))}
                  {!facilities.length && (
                    <p class="text-sm text-slate-600">No locations have been created.</p>
                  )}
                </fieldset>
                <section class="space-y-2" aria-labelledby="form-categories-heading">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="form-categories-heading" class="font-semibold">
                      Categories in this form
                    </h3>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={availableCategories.length === 0}
                      onClick={() =>
                        addCategories(
                          form,
                          availableCategories.map(({ id }) => id),
                        )
                      }
                    >
                      Add all categories
                    </Button>
                  </div>
                  {!form.categoryIds.length && (
                    <p class="text-sm text-slate-600">
                      No product categories. This form can still be used for additional resources.
                    </p>
                  )}
                  <ol class="divide-y divide-slate-200">
                    {form.categoryIds.map((id, index) => {
                      const name = categoryNames.get(id) ?? "Unavailable category";
                      return (
                        <li key={id} class="flex items-center gap-1 py-1 text-sm">
                          <span class="min-w-0 flex-1 break-words">{name}</span>
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon"
                            aria-label={`Move ${name} up`}
                            disabled={index === 0}
                            onClick={() => moveCategory(index, -1)}
                          >
                            <ArrowUp aria-hidden="true" size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon"
                            aria-label={`Move ${name} down`}
                            disabled={index === form.categoryIds.length - 1}
                            onClick={() => moveCategory(index, 1)}
                          >
                            <ArrowDown aria-hidden="true" size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon"
                            aria-label={`Remove ${name} from form`}
                            onClick={() =>
                              editForm({
                                ...form,
                                categoryIds: form.categoryIds.filter((entry) => entry !== id),
                              })
                            }
                          >
                            <X aria-hidden="true" size={16} />
                          </Button>
                        </li>
                      );
                    })}
                  </ol>
                  {availableCategories.length > 0 && (
                    <div class="flex flex-wrap items-end gap-3">
                      <OrderField label="Category to add" className="min-w-48 flex-1">
                        <select
                          class={orderInputClass}
                          value={categoryToAdd}
                          onChange={(event) => setCategoryToAdd(event.currentTarget.value)}
                        >
                          <option value="">Choose a category</option>
                          {availableCategories.map(({ id, name }) => (
                            <option key={id} value={id}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </OrderField>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={!categoryToAdd}
                        onClick={() => addCategories(form, [categoryToAdd])}
                      >
                        Add category
                      </Button>
                    </div>
                  )}
                </section>
              </AdminCard>
              <section class="space-y-3" aria-labelledby="order-detail-fields">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="order-detail-fields" class="font-semibold">
                    Custom fields
                  </h3>
                  <Button
                    ref={addFieldButton}
                    type="button"
                    variant="secondary"
                    disabled={(form.customFields?.length ?? 0) >= 40}
                    onClick={() => addField(form)}
                  >
                    <Plus aria-hidden="true" size={18} />
                    Add field
                  </Button>
                </div>
                {!form.customFields?.length && (
                  <p class="text-sm text-slate-600">No custom fields on this form.</p>
                )}
                {form.customFields?.map((field) => (
                  <FieldEditor
                    key={field.key}
                    field={resolveCustomField(field)}
                    isCustom
                    optionsManagedExternally={false}
                    onChange={({ label, options }) =>
                      updateField(form, { ...field, label, options })
                    }
                    customFieldActions={{
                      onChangeType: (fieldType) =>
                        updateField(form, {
                          ...field,
                          fieldType,
                          options: fieldType === "select" ? field.options : [],
                        }),
                      onRemove: () => {
                        editForm({
                          ...form,
                          customFields:
                            form.customFields?.filter(({ key }) => key !== field.key) ?? [],
                        });
                        addFieldButton.current?.focus();
                      },
                      focusLabel: field.key === newFieldKey,
                    }}
                  />
                ))}
              </section>
            </fieldset>
          </form>
          {validationError && <ErrorNotice error={validationError} />}
          {save.error && <ErrorNotice error={save.error} />}
          <div class="flex flex-wrap gap-3">
            <Button type="submit" form="edit-order-form" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save order form"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={save.isPending}
              onClick={() => {
                setEditor(undefined);
                setCategoryToAdd("");
                setValidationError("");
                save.reset();
                void settings.refetch();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
