'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Calendar,
  CheckCircle2,
  ImageOff,
  Info,
  RotateCcw,
  Save,
} from 'lucide-react';
import { updateTenantSettingsAction } from '@/app/actions/tenant-settings';
import { Badge, Button, Card, FormField, Input, notify } from '@/components/ui';
import {
  LOGO_CAPABILITY_STATUS,
  buildBusinessDiffPayload,
  formatSettingsDate,
  getBusinessMonogram,
  isBusinessFormDirty,
  validateBusinessForm,
  type BusinessFieldErrors,
  type BusinessFormValues,
} from '../_lib/settings-helpers';

export interface BusinessSettingsSectionProps {
  initialName: string;
  initialRif: string | null;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
  planName: string | null;
  maxUsers: number | null;
  subscriptionStatus: string | null;
  subscriptionActive: boolean;
  canEdit: boolean;
  resetSignal: number;
  onDirtyChange: (dirty: boolean) => void;
}

export default function BusinessSettingsSection({
  initialName,
  initialRif,
  createdAt,
  updatedAt,
  isActive,
  planName,
  maxUsers,
  subscriptionStatus,
  subscriptionActive,
  canEdit,
  resetSignal,
  onDirtyChange,
}: BusinessSettingsSectionProps) {
  const router = useRouter();
  const submittingRef = useRef(false);

  const [savedBaseline, setSavedBaseline] = useState<BusinessFormValues>({
    name: initialName,
    rif: initialRif ?? '',
  });
  const [name, setName] = useState(initialName);
  const [rif, setRif] = useState(initialRif ?? '');
  const [fieldErrors, setFieldErrors] = useState<BusinessFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const nextBaseline = { name: initialName, rif: initialRif ?? '' };
    setSavedBaseline(nextBaseline);
    setName(nextBaseline.name);
    setRif(nextBaseline.rif);
    setFieldErrors({});
    setServerError(null);
  }, [initialName, initialRif, resetSignal]);

  const isDirty = useMemo(
    () => isBusinessFormDirty(savedBaseline, { name, rif }),
    [savedBaseline, name, rif]
  );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleReset = () => {
    setName(savedBaseline.name);
    setRif(savedBaseline.rif);
    setFieldErrors({});
    setServerError(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || submittingRef.current || !isDirty) return;

    const validation = validateBusinessForm({ name, rif });
    if (!validation.ok) {
      setFieldErrors(validation.errors);
      return;
    }

    const diff = buildBusinessDiffPayload(savedBaseline, validation.normalized);
    const entries = Object.entries(diff);
    if (entries.length === 0) return;

    setFieldErrors({});
    setServerError(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();
      for (const [key, value] of entries) {
        if (value !== undefined) formData.set(key, value);
      }

      const result = await updateTenantSettingsAction(null, formData);
      if (result.error) {
        setServerError(result.error);
        if (result.fieldErrors) {
          setFieldErrors({
            name: result.fieldErrors.name,
            rif: result.fieldErrors.rif,
          });
        }
        notify.error(result.error);
        return;
      }

      setSavedBaseline(validation.normalized);
      setName(validation.normalized.name);
      setRif(validation.normalized.rif);
      notify.success('Datos del negocio guardados', {
        description: 'Los cambios quedaron registrados en la bitácora del negocio.',
      });
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const previewName = name.trim() || savedBaseline.name;
  const previewRif = rif.trim().toUpperCase();
  const monogram = getBusinessMonogram(previewName);

  return (
    <div className="space-y-5">
      {/* Formulario editable: datos principales */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-(--fg-primary)">
                Datos del establecimiento
              </h2>
              <Badge variant={canEdit ? 'success' : 'neutral'}>
                {canEdit ? 'Editable' : 'Solo lectura'}
              </Badge>
              {isDirty && <Badge variant="warning">Cambios sin guardar</Badge>}
            </div>
            <p className="text-xs text-(--fg-secondary)">
              Información visible en la aplicación, comprobantes y reportes exportados.
            </p>
          </div>
        </div>

        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs text-(--danger-fg)"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 max-w-xl" noValidate>
          <FormField
            label="Nombre comercial"
            htmlFor="settings-business-name"
            required
            error={fieldErrors.name}
            hint={`${name.trim().length}/120 caracteres.`}
          >
            <Input
              id="settings-business-name"
              name="name"
              value={name}
              maxLength={120}
              disabled={!canEdit || submitting}
              hasError={Boolean(fieldErrors.name)}
              onChange={(event) => {
                setName(event.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              placeholder="Ej. Comercial La Central"
              required
            />
          </FormField>

          <FormField
            label="RIF o identificación fiscal"
            htmlFor="settings-business-rif"
            error={fieldErrors.rif}
            hint="Opcional. Se muestra en el encabezado de reportes PDF y Excel (ej. J-12345678-9)."
          >
            <Input
              id="settings-business-rif"
              name="rif"
              value={rif}
              maxLength={40}
              disabled={!canEdit || submitting}
              hasError={Boolean(fieldErrors.rif)}
              onChange={(event) => {
                setRif(event.target.value);
                if (fieldErrors.rif) {
                  setFieldErrors((prev) => ({ ...prev, rif: undefined }));
                }
              }}
              placeholder="Ej. J-12345678-9"
              className="font-mono uppercase"
            />
          </FormField>

          {canEdit && (
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={!isDirty}
              >
                <Save className="size-3.5" />
                Guardar cambios
              </Button>
              {isDirty && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={submitting}
                  onClick={handleReset}
                >
                  <RotateCcw className="size-3.5" />
                  Descartar
                </Button>
              )}
            </div>
          )}
        </form>
      </Card>

      {/* Identidad visual y logotipo */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-(--fg-primary)">
                Identidad visual y logotipo
              </h2>
              <Badge variant="warning">Pendiente de habilitar</Badge>
            </div>
            <p className="text-xs text-(--fg-secondary)">
              Vista previa de cómo se presenta tu negocio actualmente en Kora y en reportes.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/70 p-4 sm:flex-row sm:items-center">
          <div
            aria-hidden="true"
            className="grid size-14 shrink-0 place-items-center rounded-2xl border border-(--border-strong) bg-(--bg-hero) font-mono text-base font-bold tracking-tight text-(--fg-hero)"
          >
            {monogram}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="truncate text-sm font-semibold text-(--fg-primary)">
              {previewName}
            </p>
            <p className="font-mono text-xs text-(--fg-secondary)">
              {previewRif ? `RIF: ${previewRif}` : 'Sin RIF registrado'}
            </p>
            <p className="text-[11px] text-(--fg-muted)">
              Monograma tipográfico automático utilizado en barra lateral y documentos PDF/Excel.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-3.5 text-xs text-(--fg-secondary)">
          <ImageOff className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
          <div className="space-y-1.5">
            <p className="font-medium text-(--fg-primary)">
              {LOGO_CAPABILITY_STATUS.headline}
            </p>
            <p className="leading-relaxed">{LOGO_CAPABILITY_STATUS.description}</p>
            <ul className="space-y-1 text-[11px] text-(--fg-muted)">
              {LOGO_CAPABILITY_STATUS.missingRequirements.map((req) => (
                <li key={req} className="flex items-start gap-1.5">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 size-1 shrink-0 rounded-full bg-(--fg-muted)"
                  />
                  <span>{req}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {/* Información general de solo lectura */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--border-subtle) pb-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-(--fg-primary)">
              Información general del negocio
            </h2>
            <p className="text-xs text-(--fg-secondary)">
              Datos informativos administrados automáticamente por la plataforma.
            </p>
          </div>
          <Badge variant="neutral">Informativo</Badge>
        </div>

        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-1">
            <dt className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
              <Building2 className="size-3.5" />
              Estado del negocio
            </dt>
            <dd className="flex items-center gap-1.5 font-semibold text-(--fg-primary)">
              <CheckCircle2 className="size-3.5 text-(--success-fg)" />
              {isActive ? 'Activo' : 'Inactivo'}
            </dd>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-1">
            <dt className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
              <Calendar className="size-3.5" />
              Registrado el
            </dt>
            <dd className="font-mono font-medium text-(--fg-primary) tabular-nums">
              {formatSettingsDate(createdAt)}
            </dd>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-1">
            <dt className="text-[11px] text-(--fg-muted)">Última actualización</dt>
            <dd className="font-mono font-medium text-(--fg-primary) tabular-nums">
              {formatSettingsDate(updatedAt)}
            </dd>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-1 sm:col-span-2 lg:col-span-3">
            <dt className="text-[11px] text-(--fg-muted)">Suscripción vigente</dt>
            <dd className="flex flex-wrap items-center gap-2 font-medium text-(--fg-primary)">
              <span>{planName ? `Plan ${planName}` : 'Sin plan asignado'}</span>
              {maxUsers !== null && (
                <span className="text-(--fg-secondary)">
                  · Hasta {maxUsers} {maxUsers === 1 ? 'usuario' : 'usuarios'}
                </span>
              )}
              <Badge variant={subscriptionActive ? 'success' : 'warning'} dot>
                {subscriptionActive
                  ? 'Activa'
                  : subscriptionStatus === 'past_due'
                    ? 'Vencida'
                    : subscriptionStatus === 'suspended'
                      ? 'Suspendida'
                      : 'Inactiva'}
              </Badge>
            </dd>
          </div>
        </dl>

        <div className="flex items-start gap-2 rounded-xl border border-(--border-subtle) bg-(--bg-surface) px-3.5 py-2.5 text-[11px] leading-relaxed text-(--fg-muted)">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Campos adicionales como dirección comercial, teléfono de contacto o razón social
            separada no existen todavía en el modelo actual del negocio. El plan y los límites
            son gestionados exclusivamente por el administrador de la plataforma.
          </span>
        </div>
      </Card>
    </div>
  );
}
