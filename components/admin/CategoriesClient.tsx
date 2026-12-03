'use client';

import { useState, type FormEvent } from 'react';
import Link from '@/components/ui/IntentLink';
import { useRouter } from 'next/navigation';
import { AlertCircle, Check, CheckCircle2, FolderOpen, LoaderCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';

interface Category { id: string; slug: string; nameEn: string; nameAr: string; isActive: boolean; _count: { products: number } }
const emptyCategory = { nameEn: '', nameAr: '' };

export function CategoriesClient({ initialCategories }: { initialCategories: Category[] }) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [added, setAdded] = useState<Category[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const categories = [...initialCategories.filter(category => !deletedIds.includes(category.id)), ...added.filter(category => !initialCategories.some(initial => initial.id === category.id) && !deletedIds.includes(category.id))];
  const [draft, setDraft] = useState(emptyCategory);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState(emptyCategory);
  const [busyCategoryId, setBusyCategoryId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function readError(response: Response, fallback: string) {
    const result = await response.json();
    return result.error || fallback;
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      const response = await fetch('/api/admin/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not add this category.');
      setAdded(previous => [...previous, result.category]);
      setSuccess(`${result.category.nameEn} added. You can now choose it when adding or editing products.`);
      setDraft(emptyCategory); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add this category.'); }
    finally { setSaving(false); }
  }

  async function updateCategory(event: FormEvent<HTMLFormElement>, categoryId: string) {
    event.preventDefault();
    if (busyCategoryId) return;
    setBusyCategoryId(categoryId); setError(''); setSuccess('');
    try {
      const response = await fetch(`/api/admin/categories/${categoryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editDraft),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update this category.'));
      setEditingId(null);
      setSuccess('Category name updated. Existing category links are unchanged.');
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update this category.'); }
    finally { setBusyCategoryId(null); }
  }

  async function toggleCategory(category: Category) {
    if (busyCategoryId) return;
    setBusyCategoryId(category.id); setError(''); setSuccess('');
    try {
      const response = await fetch(`/api/admin/categories/${category.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !category.isActive }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not change this category status.'));
      setSuccess(`${category.nameEn} ${category.isActive ? 'turned off' : 'turned on'}.`);
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not change this category status.'); }
    finally { setBusyCategoryId(null); }
  }

  async function deleteCategory(category: Category) {
    if (busyCategoryId) return;
    const productNote = category._count.products
      ? `\n\nNotice: ${category._count.products} ${category._count.products === 1 ? 'product' : 'products'} will remain in your catalog but become uncategorised.`
      : '';
    const confirmed = await confirm({
      title: `Delete "${category.nameEn}"?`,
      message: `Are you sure you want to permanently delete this category?${productNote}\nThis action cannot be undone.`,
      confirmText: 'Delete Category',
      cancelText: 'Cancel',
      type: 'danger',
    });
    if (!confirmed) return;
    setBusyCategoryId(category.id); setError(''); setSuccess('');
    try {
      const response = await fetch(`/api/admin/categories/${category.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(await readError(response, 'Could not delete this category.'));
      setDeletedIds(previous => [...previous, category.id]);
      setAdded(previous => previous.filter(item => item.id !== category.id));
      setEditingId(null);
      setSuccess(`${category.nameEn} deleted.`);
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete this category.'); }
    finally { setBusyCategoryId(null); }
  }

  return <div className="categories-page">
    <header className="workspace-page-heading"><div><span className="order-eyebrow">PRODUCT ORGANISATION</span><h1 className="font-serif">Categories</h1><p>Organise your products and add categories for your collection.</p></div><Link href="/admin/products/new" className="orders-tool-button"><Plus size={16} />Add a product</Link></header>
    <div className="categories-layout">
      <form className="categories-add-panel" onSubmit={addCategory}>
        <header><span className="categories-section-icon"><Plus size={20} /></span><div><h2>Add a category</h2><p>New categories are available in the product editor straight away.</p></div></header>
        <fieldset disabled={saving}>
          <label>English name<input required minLength={2} maxLength={100} value={draft.nameEn} onChange={event => setDraft(previous => ({ ...previous, nameEn: event.target.value }))} placeholder="e.g. Shoulder bags" /></label>
          <label>الاسم بالعربي<input required maxLength={100} lang="ar" dir="rtl" value={draft.nameAr} onChange={event => setDraft(previous => ({ ...previous, nameAr: event.target.value }))} placeholder="مثلاً: شنط كتف" /></label>
          <button type="submit" className="orders-tool-button is-primary">{saving ? <LoaderCircle size={16} className="orders-report-spinner" /> : <Plus size={16} />}{saving ? 'Adding category…' : 'Add category'}</button>
        </fieldset>
        {error && <p className="categories-feedback is-error" role="alert"><AlertCircle size={17} />{error}</p>}
        {success && <p className="categories-feedback" role="status"><CheckCircle2 size={17} />{success}</p>}
      </form>
      <section className="categories-list-panel" aria-labelledby="categories-list-title">
        <header><h2 id="categories-list-title">Your categories</h2><span>{categories.length} categories</span></header>
        {categories.length ? <div className="categories-list">{categories.map(category => <article key={category.id}>
          <span className="categories-section-icon"><FolderOpen size={21} /></span>
          {editingId === category.id ? (
            <form className="category-edit-form" onSubmit={event => updateCategory(event, category.id)}>
              <label>English name<input required minLength={2} maxLength={100} value={editDraft.nameEn} onChange={event => setEditDraft(previous => ({ ...previous, nameEn: event.target.value }))} /></label>
              <label>الاسم بالعربي<input required maxLength={100} lang="ar" dir="rtl" value={editDraft.nameAr} onChange={event => setEditDraft(previous => ({ ...previous, nameAr: event.target.value }))} /></label>
              <div><button type="submit" className="category-action is-save" disabled={busyCategoryId === category.id} aria-label="Save category"><Check size={16} />Save</button><button type="button" className="category-action" onClick={() => setEditingId(null)} disabled={busyCategoryId === category.id}><X size={16} />Cancel</button></div>
            </form>
          ) : (
            <div className="category-names"><h3>{category.nameEn}</h3><p lang="ar" dir="rtl">{category.nameAr}</p></div>
          )}
          <div className="category-meta"><span>{category._count.products} {category._count.products === 1 ? 'product' : 'products'}</span><small className={category.isActive ? 'is-active' : ''}>{category.isActive ? 'Active' : 'Inactive'}</small></div>
          <div className="category-actions">
            <button type="button" className="category-action" onClick={() => { setEditingId(category.id); setEditDraft({ nameEn: category.nameEn, nameAr: category.nameAr }); setError(''); setSuccess(''); }} disabled={!!busyCategoryId || editingId === category.id} aria-label={`Edit ${category.nameEn}`}><Pencil size={15} />Edit</button>
            <button type="button" className={`category-action${category.isActive ? ' is-off' : ' is-on'}`} onClick={() => toggleCategory(category)} disabled={!!busyCategoryId || editingId === category.id} aria-label={`${category.isActive ? 'Turn off' : 'Turn on'} ${category.nameEn}`}>{busyCategoryId === category.id ? <LoaderCircle size={15} className="orders-report-spinner" /> : <span className="category-toggle-indicator" aria-hidden="true" />}Turn {category.isActive ? 'off' : 'on'}</button>
            <button type="button" className="category-action is-delete" onClick={() => deleteCategory(category)} disabled={!!busyCategoryId || editingId === category.id} aria-label={`Delete ${category.nameEn}`}>{busyCategoryId === category.id ? <LoaderCircle size={15} className="orders-report-spinner" /> : <Trash2 size={15} />}Delete</button>
          </div>
        </article>)}</div> : <div className="categories-empty"><FolderOpen size={28} /><h3>No categories yet</h3><p>Add your first category to start organising products.</p></div>}
        {(error || success) && <p className={`categories-feedback${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'}>{error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}{error || success}</p>}
      </section>
    </div>
  </div>;
}
