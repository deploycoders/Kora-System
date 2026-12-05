'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import type { ProductCategoryRow } from '@kora/db';
import {
  createProductCategoryAction,
  deleteProductCategoryAction,
  updateProductCategoryAction,
} from '@/app/actions/inventory';
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  notify,
} from '@/components/ui';

interface CategoryManagerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: ProductCategoryRow[];
  productCounts: Record<string, number>;
}

export default function CategoryManagerModal({
  open,
  onOpenChange,
  categories,
  productCounts,
}: CategoryManagerModalProps) {
  const router = useRouter();
  const submittingRef = useRef(false);

  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ProductCategoryRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    if (!newName.trim()) {
      notify.error('El nombre de la categoría es obligatorio.');
      return;
    }

    submittingRef.current = true;
    setCreating(true);
    try {
      const formData = new FormData();
      formData.set('name', newName.trim());
      formData.set('description', newDescription.trim());
      const result = await createProductCategoryAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }
      notify.success('Categoría creada', {
        description: `${newName.trim()} ya está disponible en el catálogo.`,
      });
      setNewName('');
      setNewDescription('');
      router.refresh();
    } finally {
      submittingRef.current = false;
      setCreating(false);
    }
  };

  const startEdit = (category: ProductCategoryRow) => {
    setEditingId(category.id);
    setEditName(category.name);
    setEditDescription(category.description ?? '');
  };

  const handleUpdate = async (categoryId: string) => {
    if (submittingRef.current) return;
    if (!editName.trim()) {
      notify.error('El nombre de la categoría es obligatorio.');
      return;
    }

    submittingRef.current = true;
    setUpdatingId(categoryId);
    try {
      const formData = new FormData();
      formData.set('category_id', categoryId);
      formData.set('name', editName.trim());
      formData.set('description', editDescription.trim());
      const result = await updateProductCategoryAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }
      notify.success('Categoría actualizada');
      setEditingId(null);
      router.refresh();
    } finally {
      submittingRef.current = false;
      setUpdatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || submittingRef.current) return;
    submittingRef.current = true;
    setDeleting(true);
    try {
      const formData = new FormData();
      formData.set('category_id', deleteTarget.id);
      const result = await deleteProductCategoryAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }
      notify.success('Categoría eliminada', {
        description: `${deleteTarget.name} fue eliminada.`,
      });
      setDeleteTarget(null);
      router.refresh();
    } finally {
      submittingRef.current = false;
      setDeleting(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!creating && !updatingId && !deleting) {
            onOpenChange(next);
          }
        }}
        title="Categorías de productos"
        description="Organiza el catálogo para agilizar búsquedas en inventario y punto de venta. No se pueden eliminar categorías con productos asociados."
        maxWidthClassName="max-w-xl"
        footer={
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        }
      >
        <div className="space-y-4">
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nueva categoría (ej. Bebidas)"
              maxLength={80}
              className="sm:col-span-5"
              aria-label="Nombre de nueva categoría"
            />
            <Input
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Descripción opcional"
              maxLength={160}
              className="sm:col-span-5"
              aria-label="Descripción de nueva categoría"
            />
            <Button
              type="submit"
              variant="primary"
              loading={creating}
              className="sm:col-span-2"
            >
              <Plus className="size-3.5" />
              Crear
            </Button>
          </form>

          {categories.length === 0 ? (
            <EmptyState
              icon={<Tag className="size-5" />}
              title="Sin categorías creadas"
              description="Crea tu primera categoría para agrupar productos en inventario y ventas."
            />
          ) : (
            <ul className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle) bg-(--bg-surface)">
              {categories.map((category) => {
                const count = productCounts[category.id] ?? 0;
                const isEditing = editingId === category.id;
                const isUpdating = updatingId === category.id;

                if (isEditing) {
                  return (
                    <li key={category.id} className="p-3 space-y-2 bg-(--bg-surface-subtle)">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Nombre"
                          maxLength={80}
                          aria-label="Editar nombre de categoría"
                        />
                        <Input
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          placeholder="Descripción opcional"
                          maxLength={160}
                          aria-label="Editar descripción de categoría"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isUpdating}
                          onClick={() => setEditingId(null)}
                        >
                          <X className="size-3.5" />
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          loading={isUpdating}
                          onClick={() => handleUpdate(category.id)}
                        >
                          <Check className="size-3.5" />
                          Guardar
                        </Button>
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={category.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-(--fg-primary)">
                          {category.name}
                        </span>
                        <Badge variant="neutral">
                          {count} {count === 1 ? 'producto' : 'productos'}
                        </Badge>
                      </div>
                      {category.description && (
                        <p className="mt-0.5 text-[11px] text-(--fg-muted) truncate">
                          {category.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => startEdit(category)}
                        aria-label={`Editar categoría ${category.name}`}
                      >
                        <Pencil className="size-3.5" />
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={count > 0}
                        title={
                          count > 0
                            ? 'Reasigna los productos antes de eliminar esta categoría'
                            : 'Eliminar categoría'
                        }
                        onClick={() => setDeleteTarget(category)}
                        aria-label={`Eliminar categoría ${category.name}`}
                        className="text-(--danger-fg) hover:bg-(--danger-bg)"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next && !deleting) setDeleteTarget(null);
        }}
        title="Eliminar categoría"
        description={
          deleteTarget
            ? `¿Deseas eliminar la categoría "${deleteTarget.name}"? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar categoría"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}
