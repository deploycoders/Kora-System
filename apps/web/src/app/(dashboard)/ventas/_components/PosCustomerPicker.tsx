'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Check,
  IdCard,
  Lock,
  MapPin,
  Phone,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createCustomerAction,
  type CreatedCustomerSummary,
  type CustomerActionState,
} from '@/app/actions/customers';
import {
  Badge,
  Button,
  FormField,
  Input,
  SearchBox,
  notify,
} from '@/components/ui';
import {
  formatDocumentIdForStorage,
  normalizeDocumentIdKey,
  searchPosCustomers,
  type CustomerLookupCandidate,
} from '../_lib/customer-lookup';

export default function PosCustomerPicker({
  customers,
  customersEnabled,
  selectedCustomerId,
  disabled = false,
  onSelectCustomer,
  onCustomerCreated,
}: {
  customers: readonly CustomerLookupCandidate[];
  customersEnabled: boolean;
  selectedCustomerId: string;
  disabled?: boolean;
  onSelectCustomer: (customerId: string) => void;
  onCustomerCreated: (customer: CreatedCustomerSummary) => void;
}) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isChanging, setIsChanging] = useState(false);

  // Estado del formulario rápido inline (preservado en error, sin afectar el carrito)
  const [registerOpen, setRegisterOpen] = useState(false);
  const [docInput, setDocInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [registerSeq, setRegisterSeq] = useState(0);

  const submittingRef = useRef(false);
  const [actionState, formAction, isPending] = useActionState<CustomerActionState, FormData>(
    async (_prev, formData) => createCustomerAction(_prev, formData),
    {}
  );

  useEffect(() => {
    if (!isPending) {
      submittingRef.current = false;
    }
  }, [isPending]);

  useEffect(() => {
    if (registerSeq === 0) return;
    if (actionState?.success && actionState.customer) {
      const created = actionState.customer;
      onCustomerCreated(created);
      onSelectCustomer(created.id);
      setRegisterOpen(false);
      setIsChanging(false);
      setQuery('');
      setDebouncedQuery('');
      setDocInput('');
      setNameInput('');
      setPhoneInput('');
      setAddressInput('');
      notify.success(`Cliente "${created.name}" registrado y asociado a la venta.`);
    } else if (actionState?.error) {
      notify.error(actionState.error);
    }
  }, [registerSeq, actionState, onCustomerCreated, onSelectCustomer]);

  const selectedCustomer = useMemo(
    () =>
      selectedCustomerId
        ? customers.find((c) => c.id === selectedCustomerId && c.is_active) ?? null
        : null,
    [customers, selectedCustomerId]
  );

  const lookup = useMemo(
    () => searchPosCustomers(customers, debouncedQuery),
    [customers, debouncedQuery]
  );

  const existingByDoc = useMemo(() => {
    const key = normalizeDocumentIdKey(docInput);
    if (key.length < 4) return null;
    return (
      customers.find(
        (c) => c.is_active && normalizeDocumentIdKey(c.document_id) === key
      ) ?? null
    );
  }, [customers, docInput]);

  const openQuickRegisterFromQuery = () => {
    const trimmed = query.trim();
    if (lookup.queryIsDocument) {
      setDocInput(lookup.formattedDocumentDraft || formatDocumentIdForStorage(trimmed));
      setNameInput('');
    } else {
      setDocInput('');
      setNameInput(trimmed);
    }
    setPhoneInput('');
    setAddressInput('');
    setRegisterOpen(true);
  };

  const handleSelect = (customer: CustomerLookupCandidate) => {
    onSelectCustomer(customer.id);
    setIsChanging(false);
    setRegisterOpen(false);
    setQuery('');
    setDebouncedQuery('');
  };

  const handleRemoveCustomer = () => {
    onSelectCustomer('');
    setIsChanging(false);
    setRegisterOpen(false);
    setQuery('');
    setDebouncedQuery('');
  };

  const handleRegisterSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending || submittingRef.current || disabled) return;

    const cleanName = nameInput.trim();
    if (!cleanName) return;

    submittingRef.current = true;
    const formattedDoc = docInput.trim() ? formatDocumentIdForStorage(docInput) : '';
    const formData = new FormData();
    formData.set('name', cleanName);
    formData.set('document_id', formattedDoc);
    formData.set('phone', phoneInput.trim());
    formData.set('address', addressInput.trim());

    setRegisterSeq((n) => n + 1);
    startTransition(() => {
      formAction(formData);
    });
  };

  // Plan sin módulo de clientes: bloqueo claro sin exponer controles que el servidor rechazará
  if (!customersEnabled) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary)">
            <User className="size-3.5 text-(--fg-muted)" />
            Cliente
          </span>
          <Badge variant="neutral">
            <Lock className="size-2.5" />
            Plan
          </Badge>
        </div>
        <div className="rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) px-3 py-2 text-xs text-(--fg-secondary)">
          Consumidor ocasional{' '}
          <span className="text-(--fg-muted)">
            (identificación y registro de clientes no incluidos en el plan actual)
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary)">
          <User className="size-3.5 text-(--fg-muted)" />
          Cliente
        </span>
        {selectedCustomer && !isChanging && !registerOpen ? (
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setIsChanging(true)}
              disabled={disabled}
              className="font-medium text-(--fg-secondary) hover:text-(--fg-primary) hover:underline disabled:opacity-45"
            >
              Cambiar
            </button>
            <button
              type="button"
              onClick={handleRemoveCustomer}
              disabled={disabled}
              className="font-medium text-(--danger-fg) hover:underline disabled:opacity-45"
            >
              Quitar
            </button>
          </div>
        ) : !registerOpen ? (
          <button
            type="button"
            onClick={openQuickRegisterFromQuery}
            disabled={disabled}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-(--fg-primary) hover:underline disabled:opacity-45"
          >
            <UserPlus className="size-3" />
            Nuevo cliente
          </button>
        ) : null}
      </div>

      {/* Ficha compacta del cliente seleccionado */}
      {selectedCustomer && !isChanging && !registerOpen ? (
        <div className="rounded-lg border border-(--border-strong) bg-(--bg-surface-subtle)/70 p-3 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-(--fg-primary)">
                {selectedCustomer.name}
              </div>
              {selectedCustomer.document_id && (
                <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-(--fg-secondary)">
                  <IdCard className="size-3 text-(--fg-muted)" />
                  {selectedCustomer.document_id}
                </div>
              )}
            </div>
            <Badge variant="success" dot>
              Asociado
            </Badge>
          </div>

          {(selectedCustomer.phone || selectedCustomer.address) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-(--border-subtle) pt-1.5 text-[11px] text-(--fg-muted)">
              {selectedCustomer.phone && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Phone className="size-3 shrink-0" />
                  {selectedCustomer.phone}
                </span>
              )}
              {selectedCustomer.address && (
                <span className="inline-flex items-center gap-1 truncate max-w-full">
                  <MapPin className="size-3 shrink-0" />
                  <span className="truncate">{selectedCustomer.address}</span>
                </span>
              )}
            </div>
          )}
        </div>
      ) : registerOpen ? (
        /* Formulario rápido inline (sin perder carrito ni importes) */
        <form
          onSubmit={handleRegisterSubmit}
          className="rounded-xl border border-(--border-strong) bg-(--bg-surface-subtle)/60 p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-(--border-subtle) pb-2">
            <div className="flex items-center gap-1.5">
              <UserPlus className="size-3.5 text-(--fg-primary)" />
              <span className="text-xs font-semibold text-(--fg-primary)">
                Registrar nuevo cliente
              </span>
            </div>
            <button
              type="button"
              aria-label="Cerrar registro de cliente"
              onClick={() => {
                if (!isPending) setRegisterOpen(false);
              }}
              className="inline-flex size-6 items-center justify-center rounded-md text-(--fg-muted) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {registerSeq > 0 && actionState?.error && (
            <div
              role="alert"
              className="rounded-lg border border-(--danger-border) bg-(--danger-bg) px-2.5 py-2 text-[11px] text-(--danger-fg)"
            >
              {actionState.error}
            </div>
          )}

          <FormField
            label="Cédula o RIF"
            htmlFor="pos_new_customer_doc"
            hint="Opcional · Ej. V-12345678 o J-12345678-9"
          >
            <Input
              id="pos_new_customer_doc"
              name="document_id"
              value={docInput}
              onChange={(event) => setDocInput(event.target.value)}
              placeholder="V-12345678"
              disabled={isPending}
              className="h-8.5 font-mono text-xs"
            />
          </FormField>

          {existingByDoc && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--warning-border) bg-(--warning-bg) px-2.5 py-2 text-[11px] text-(--warning-fg)">
              <span className="min-w-0 truncate">
                Ya existe:{' '}
                <strong className="font-semibold text-(--fg-primary)">
                  {existingByDoc.name}
                </strong>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleSelect(existingByDoc)}
                className="h-7 shrink-0 px-2 text-[11px]"
              >
                <Check className="size-3" />
                Usar existente
              </Button>
            </div>
          )}

          <FormField
            label="Nombre y apellido o razón social"
            htmlFor="pos_new_customer_name"
            required
          >
            <Input
              id="pos_new_customer_name"
              name="name"
              required
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value)}
              placeholder="Ej. María Pérez o Comercial La Palma"
              disabled={isPending}
              autoFocus={Boolean(docInput)}
              className="h-8.5 text-xs"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <FormField label="Teléfono" htmlFor="pos_new_customer_phone">
              <Input
                id="pos_new_customer_phone"
                name="phone"
                type="tel"
                value={phoneInput}
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder="0414-0000000"
                disabled={isPending}
                className="h-8.5 font-mono text-xs"
              />
            </FormField>

            <FormField label="Dirección" htmlFor="pos_new_customer_address">
              <Input
                id="pos_new_customer_address"
                name="address"
                value={addressInput}
                onChange={(event) => setAddressInput(event.target.value)}
                placeholder="Zona / dirección"
                disabled={isPending}
                className="h-8.5 text-xs"
              />
            </FormField>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRegisterOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={isPending}
              disabled={!nameInput.trim() || isPending}
            >
              {isPending ? 'Guardando...' : 'Guardar y asociar'}
            </Button>
          </div>
        </form>
      ) : (
        /* Buscador prioritario por Cédula/RIF y alternativo por nombre/teléfono */
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <SearchBox
              value={query}
              onChange={setQuery}
              onDebouncedChange={setDebouncedQuery}
              debounceMs={240}
              placeholder="Buscar por cédula, RIF (V-...) o nombre..."
              ariaLabel="Identificar cliente por cédula, RIF o nombre"
              className="flex-1"
            />
            {isChanging && selectedCustomer && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsChanging(false);
                  setQuery('');
                  setDebouncedQuery('');
                }}
              >
                Cancelar
              </Button>
            )}
          </div>

          {lookup.mode === 'idle' && (
            <div className="text-[11px] text-(--fg-muted)">
              Sin cliente asociado · se emitirá como{' '}
              <strong className="font-medium text-(--fg-secondary)">Consumidor ocasional</strong>.
            </div>
          )}

          {/* Coincidencia exacta por cédula / RIF */}
          {lookup.mode === 'exact_document' && lookup.exactMatch && (
            <div className="rounded-lg border border-(--success-border) bg-(--success-bg)/70 p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-(--success-fg)">
                    Cliente encontrado por documento
                  </div>
                  <div className="mt-0.5 truncate text-xs font-semibold text-(--fg-primary)">
                    {lookup.exactMatch.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[11px] text-(--fg-secondary)">
                    {lookup.exactMatch.document_id && (
                      <span className="font-mono">{lookup.exactMatch.document_id}</span>
                    )}
                    {lookup.exactMatch.phone && (
                      <span className="font-mono">{lookup.exactMatch.phone}</span>
                    )}
                  </div>
                  {lookup.exactMatch.address && (
                    <div className="mt-0.5 truncate text-[11px] text-(--fg-muted)">
                      {lookup.exactMatch.address}
                    </div>
                  )}
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleSelect(lookup.exactMatch!)}
                  className="shrink-0"
                >
                  <Check className="size-3.5" />
                  Seleccionar
                </Button>
              </div>
            </div>
          )}

          {/* Varias coincidencias o resultados por nombre/teléfono (selección explícita) */}
          {lookup.mode === 'matches' && (
            <div className="overflow-hidden rounded-lg border border-(--border-subtle) bg-(--bg-surface)">
              <ul className="max-h-44 divide-y divide-(--border-subtle) overflow-y-auto">
                {lookup.matches.map((candidate) => (
                  <li key={candidate.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(candidate)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-(--bg-surface-subtle)"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-(--fg-primary)">
                          {candidate.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-(--fg-muted)">
                          {candidate.document_id && (
                            <span className="font-mono">{candidate.document_id}</span>
                          )}
                          {candidate.phone && <span className="font-mono">{candidate.phone}</span>}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-(--fg-primary)">
                        Elegir
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="border-t border-(--border-subtle) bg-(--bg-surface-subtle)/60 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-(--fg-muted)">¿No es ninguno de estos?</span>
                <button
                  type="button"
                  onClick={openQuickRegisterFromQuery}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-(--fg-primary) hover:underline"
                >
                  <UserPlus className="size-3" />
                  Registrar nuevo cliente
                </button>
              </div>
            </div>
          )}

          {/* Cliente no encontrado: acción clara preservando el documento/nombre buscado */}
          {lookup.mode === 'not_found' && (
            <div className="rounded-lg border border-dashed border-(--border-strong) bg-(--bg-surface-subtle)/60 p-3 space-y-2">
              <div className="text-xs text-(--fg-secondary)">
                No se encontró ningún cliente para{' '}
                <strong className="font-mono text-(--fg-primary)">{debouncedQuery.trim()}</strong>.
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={openQuickRegisterFromQuery}
                className="w-full"
              >
                <UserPlus className="size-3.5" />
                Registrar nuevo cliente
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
