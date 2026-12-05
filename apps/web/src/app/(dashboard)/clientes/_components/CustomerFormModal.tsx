'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import type { CustomerRow } from '@kora/db';
import { createCustomerAction, updateCustomerAction } from '@/app/actions/customers';
import {
  Button,
  Dialog,
  FormField,
  Input,
  Select,
  Textarea,
  notify,
} from '@/components/ui';
import {
  CUSTOMER_DOCUMENT_TYPES,
  composeDocumentId,
  findDuplicateCustomerByDocument,
  parseDocumentIdParts,
  validateCustomerDocument,
  validateCustomerEmail,
  type CustomerDocumentType,
} from '../_lib/customer-helpers';

interface CustomerFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer?: CustomerRow | null;
  existingCustomers?: readonly Pick<CustomerRow, 'id' | 'name' | 'document_id'>[];
}

interface CustomerFieldErrors {
  name?: string;
  document?: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
}

export default function CustomerFormModal({
  open,
  onOpenChange,
  customer = null,
  existingCustomers = [],
}: CustomerFormModalProps) {
  const router = useRouter();
  const formId = useId();
  const submittingRef = useRef(false);
  const isEdit = Boolean(customer);

  const [docType, setDocType] = useState<CustomerDocumentType>('V');
  const [docNumber, setDocNumber] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CustomerFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (customer) {
      const parsedDoc = parseDocumentIdParts(customer.document_id);
      setDocType(parsedDoc.type);
      setDocNumber(parsedDoc.number);
      setName(customer.name ?? '');
      setPhone(customer.phone ?? '');
      setEmail(customer.email ?? '');
      setAddress(customer.address ?? '');
      setNotes(customer.notes ?? '');
    } else {
      setDocType('V');
      setDocNumber('');
      setName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setNotes('');
    }
    setFieldErrors({});
    setServerError(null);
  }, [open, customer]);

  const docTypeConfig = useMemo(
    () =>
      CUSTOMER_DOCUMENT_TYPES.find((item) => item.value === docType) ??
      CUSTOMER_DOCUMENT_TYPES[0],
    [docType]
  );

  const formattedDocumentPreview = useMemo(
    () => composeDocumentId(docType, docNumber),
    [docType, docNumber]
  );

  const duplicateCustomer = useMemo(
    () =>
      formattedDocumentPreview
        ? findDuplicateCustomerByDocument(
            existingCustomers,
            formattedDocumentPreview,
            customer?.id
          )
        : null,
    [existingCustomers, formattedDocumentPreview, customer?.id]
  );

  const validate = (): { errors: CustomerFieldErrors; formattedDoc: string; cleanEmail: string } => {
    const errors: CustomerFieldErrors = {};

    const cleanName = name.trim();
    if (!cleanName) {
      errors.name = 'El nombre del cliente es obligatorio.';
    } else if (cleanName.length < 2) {
      errors.name = 'Ingresa al menos 2 caracteres para el nombre.';
    }

    const docResult = validateCustomerDocument(docType, docNumber);
    let formattedDoc = '';
    if (!docResult.ok) {
      errors.document = docResult.error;
    } else {
      formattedDoc = docResult.formatted;
      if (formattedDoc && duplicateCustomer) {
        errors.document = `Ya existe un cliente registrado con el documento ${formattedDoc} (${duplicateCustomer.name}).`;
      }
    }

    const emailResult = validateCustomerEmail(email);
    let cleanEmail = '';
    if (!emailResult.ok) {
      errors.email = emailResult.error;
    } else {
      cleanEmail = emailResult.value;
    }

    if (phone.trim().length > 40) {
      errors.phone = 'El teléfono no puede superar los 40 caracteres.';
    }
    if (address.trim().length > 240) {
      errors.address = 'La dirección no puede superar los 240 caracteres.';
    }
    if (notes.trim().length > 500) {
      errors.notes = 'Las notas no pueden superar los 500 caracteres.';
    }

    return { errors, formattedDoc, cleanEmail };
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const { errors, formattedDoc, cleanEmail } = validate();
    setFieldErrors(errors);
    setServerError(null);
    if (Object.keys(errors).length > 0) return;

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      if (customer) {
        formData.set('customer_id', customer.id);
      }
      formData.set('name', name.trim());
      formData.set('document_id', formattedDoc);
      formData.set('phone', phone.trim());
      formData.set('email', cleanEmail);
      formData.set('address', address.trim());
      formData.set('notes', notes.trim());

      const result = customer
        ? await updateCustomerAction(null, formData)
        : await createCustomerAction(null, formData);

      if (result.error) {
        setServerError(result.error);
        notify.error(result.error);
        return;
      }

      notify.success(customer ? 'Cliente actualizado' : 'Cliente registrado', {
        description: customer
          ? `Los datos de ${name.trim()} se guardaron correctamente.`
          : `${name.trim()} ya está disponible en el directorio y en Ventas.`,
      });
      onOpenChange(false);
      router.refresh();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
      title={isEdit ? 'Editar cliente' : 'Nuevo cliente'}
      description={
        isEdit
          ? 'Actualiza la información de identificación y contacto del cliente.'
          : 'Registra un cliente para identificar sus compras y consultar su historial comercial.'
      }
      maxWidthClassName="max-w-xl"
      closeOnEscape={!isSubmitting}
      closeOnOverlayClick={!isSubmitting}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={isSubmitting}
          >
            {isEdit ? 'Guardar cambios' : 'Registrar cliente'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-5" noValidate>
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs font-medium text-(--danger-fg)"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        {/* Sección 1: Identificación */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-(--fg-primary)">Identificación</h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            <FormField
              label="Tipo de documento"
              htmlFor={`${formId}-doc-type`}
              className="sm:col-span-5"
            >
              <Select
                id={`${formId}-doc-type`}
                value={docType}
                disabled={isSubmitting}
                onChange={(e) => {
                  setDocType(e.target.value as CustomerDocumentType);
                  if (fieldErrors.document) {
                    setFieldErrors((prev) => ({ ...prev, document: undefined }));
                  }
                }}
              >
                {CUSTOMER_DOCUMENT_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Número de documento"
              htmlFor={`${formId}-doc-number`}
              className="sm:col-span-7"
              error={
                fieldErrors.document ??
                (duplicateCustomer && formattedDocumentPreview
                  ? `Ya registrado para ${duplicateCustomer.name}.`
                  : undefined)
              }
              hint={
                formattedDocumentPreview && !duplicateCustomer
                  ? `Se guardará como ${formattedDocumentPreview}`
                  : 'Opcional · Único por negocio.'
              }
            >
              <Input
                id={`${formId}-doc-number`}
                name="document_number"
                value={docNumber}
                disabled={isSubmitting}
                onChange={(e) => {
                  setDocNumber(e.target.value);
                  if (fieldErrors.document) {
                    setFieldErrors((prev) => ({ ...prev, document: undefined }));
                  }
                }}
                placeholder={docTypeConfig.placeholder}
                hasError={Boolean(fieldErrors.document || duplicateCustomer)}
                maxLength={35}
                className="font-mono"
              />
            </FormField>

            <FormField
              label="Nombre completo o razón social"
              htmlFor={`${formId}-name`}
              required
              error={fieldErrors.name}
              className="sm:col-span-12"
            >
              <Input
                id={`${formId}-name`}
                name="name"
                value={name}
                disabled={isSubmitting}
                onChange={(e) => {
                  setName(e.target.value);
                  if (fieldErrors.name) {
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder="Ej. María José Pérez o Inversiones El Valle C.A."
                hasError={Boolean(fieldErrors.name)}
                maxLength={160}
                autoFocus
              />
            </FormField>
          </div>
        </section>

        {/* Sección 2: Contacto */}
        <section className="space-y-3 border-t border-(--border-subtle) pt-4">
          <h3 className="text-xs font-semibold text-(--fg-primary)">Contacto</h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField
              label="Teléfono"
              htmlFor={`${formId}-phone`}
              error={fieldErrors.phone}
            >
              <Input
                id={`${formId}-phone`}
                name="phone"
                type="tel"
                value={phone}
                disabled={isSubmitting}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (fieldErrors.phone) {
                    setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
                placeholder="Ej. 0414-5551234"
                hasError={Boolean(fieldErrors.phone)}
                maxLength={40}
                className="font-mono"
              />
            </FormField>

            <FormField
              label="Correo electrónico"
              htmlFor={`${formId}-email`}
              error={fieldErrors.email}
            >
              <Input
                id={`${formId}-email`}
                name="email"
                type="email"
                value={email}
                disabled={isSubmitting}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                placeholder="cliente@correo.com"
                hasError={Boolean(fieldErrors.email)}
                maxLength={254}
              />
            </FormField>

            <FormField
              label="Dirección"
              htmlFor={`${formId}-address`}
              error={fieldErrors.address}
              className="sm:col-span-2"
            >
              <Input
                id={`${formId}-address`}
                name="address"
                value={address}
                disabled={isSubmitting}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (fieldErrors.address) {
                    setFieldErrors((prev) => ({ ...prev, address: undefined }));
                  }
                }}
                placeholder="Zona, calle o referencia de entrega"
                hasError={Boolean(fieldErrors.address)}
                maxLength={240}
              />
            </FormField>
          </div>
        </section>

        {/* Sección 3: Notas */}
        <section className="space-y-3 border-t border-(--border-subtle) pt-4">
          <FormField
            label="Notas internas (opcional)"
            htmlFor={`${formId}-notes`}
            error={fieldErrors.notes}
            hint="Preferencias de atención, referencias o condiciones comerciales."
          >
            <Textarea
              id={`${formId}-notes`}
              name="notes"
              value={notes}
              disabled={isSubmitting}
              onChange={(e) => {
                setNotes(e.target.value);
                if (fieldErrors.notes) {
                  setFieldErrors((prev) => ({ ...prev, notes: undefined }));
                }
              }}
              placeholder="Agrega observaciones relevantes sobre este cliente..."
              hasError={Boolean(fieldErrors.notes)}
              maxLength={500}
              className="min-h-[72px]"
            />
          </FormField>
        </section>
      </form>
    </Dialog>
  );
}
