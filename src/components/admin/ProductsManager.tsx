import React, { useState } from 'react';
import { Plus, Pencil, Trash2, ShoppingBag, PackageCheck, Palette, Image as ImageIcon } from 'lucide-react';
import { Product, ProductColorVariant } from '../../types';
import {
  formatRs,
  getColorSwatchHex,
  getEffectivePrice,
  hasActiveOffer,
  safeUrl,
} from '../../utils/formatters';
import {
  bulkUpdateStock,
  deleteProduct,
  saveProduct,
  seedStarterCatalog,
} from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';

const QUICK_COLORS = ['Black', 'White', 'Pink', 'Brown', 'Beige', 'Maroon'];

const PRESET_IMAGES = [
  { label: 'Black Bag (Gallery)', url: 'https://i.postimg.cc/q7N4tRPx/black-Bag.jpg' },
  { label: 'Black Real (Gallery)', url: 'https://i.postimg.cc/Dzhw8sQm/black-real.jpg' },
  { label: 'White Bag (Gallery)', url: 'https://i.postimg.cc/Xvr4ZJRx/white-Bag.jpg' },
  { label: 'White Real (Gallery)', url: 'https://i.postimg.cc/7L4Zf71h/white-real.jpg' },
  { label: 'Pink Bag (Gallery)', url: 'https://i.postimg.cc/13Cy56jv/pink-Bag.jpg' },
  { label: 'Pink Real (Gallery)', url: 'https://i.postimg.cc/FKvH7cb5/pink-real.jpg' },
  { label: 'Noir Tote Lifestyle', url: '/src/assets/images/photo_tote_detail_1798095240894.jpg' },
  { label: 'Noir Tote Studio', url: '/src/assets/images/bag_tote_noir_1798092989894.jpg' },
  { label: 'Cognac Crossbody Lifestyle', url: '/src/assets/images/photo_crossbody_detail_1798095241608.jpg' },
  { label: 'Cognac Crossbody Studio', url: '/src/assets/images/bag_crossbody_cognac_1798092987506.jpg' },
  { label: 'Charcoal Backpack Lifestyle', url: '/src/assets/images/photo_backpack_detail_1798095240790.jpg' },
  { label: 'Charcoal Backpack Studio', url: '/src/assets/images/bag_backpack_charcoal_1798092990169.jpg' },
  { label: 'Taupe Wallet Lifestyle', url: '/src/assets/images/photo_wallet_detail_1798095241233.jpg' },
  { label: 'Taupe Wallet Studio', url: '/src/assets/images/bag_wallet_taupe_1798092989935.jpg' },
];

interface ProductsManagerProps {
  products: Product[];
  productCosts: Record<string, number>;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function ProductsManager({
  products,
  productCosts,
  isAdmin,
  onRefresh,
  onNotify,
}: ProductsManagerProps) {
  const [mode, setMode] = useState<'catalog' | 'stock'>('catalog');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Handbags');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [material, setMaterial] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [strapType, setStrapType] = useState('');
  const [colors, setColors] = useState('');
  const [colorVariants, setColorVariants] = useState<Array<{ color: string; image: string; stock: string }>>([]);
  const [activeVariantPresetIdx, setActiveVariantPresetIdx] = useState<number | null>(null);
  const [capacity, setCapacity] = useState('');
  const [price, setPrice] = useState(0);
  const [offerPrice, setOfferPrice] = useState(0);
  const [cost, setCost] = useState(0);
  const [stock, setStock] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(3);
  const [img1, setImg1] = useState('');
  const [img2, setImg2] = useState('');
  const [img3, setImg3] = useState('');
  const [activePhotoSlot, setActivePhotoSlot] = useState<1 | 2 | 3>(1);
  const [active, setActive] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [saving, setSaving] = useState(false);

  const [stockEdits, setStockEdits] = useState<Record<string, number>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const hasVariantStock = colorVariants.some(
    (v) => v.color.trim().length > 0 && v.stock.trim() !== ''
  );
  const summedVariantStock = colorVariants.reduce((sum, v) => {
    if (!v.color.trim() || v.stock.trim() === '') return sum;
    const n = Math.max(0, Math.floor(Number(v.stock) || 0));
    return sum + n;
  }, 0);

  function addColorVariantRow(presetColor = '') {
    if (colorVariants.length >= 12) {
      onNotify('You can add up to 12 colors per product.', 'info');
      return;
    }
    if (
      presetColor &&
      colorVariants.some((v) => v.color.trim().toLowerCase() === presetColor.toLowerCase())
    ) {
      return;
    }
    setColorVariants((prev) => [...prev, { color: presetColor, image: '', stock: '' }]);
  }

  function updateColorVariantRow(
    idx: number,
    patch: Partial<{ color: string; image: string; stock: string }>
  ) {
    setColorVariants((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function removeColorVariantRow(idx: number) {
    setColorVariants((prev) => prev.filter((_, i) => i !== idx));
    if (activeVariantPresetIdx === idx) setActiveVariantPresetIdx(null);
    else if (activeVariantPresetIdx !== null && activeVariantPresetIdx > idx) {
      setActiveVariantPresetIdx(activeVariantPresetIdx - 1);
    }
  }

  function resetForm() {
    setEditingId(null);
    setName('');
    setCategory('Handbags');
    setDescription('');
    setSku('');
    setMaterial('');
    setDimensions('');
    setStrapType('');
    setColors('');
    setColorVariants([]);
    setActiveVariantPresetIdx(null);
    setCapacity('');
    setPrice(0);
    setOfferPrice(0);
    setCost(0);
    setStock(0);
    setLowStockThreshold(3);
    setImg1('');
    setImg2('');
    setImg3('');
    setActivePhotoSlot(1);
    setActive(true);
    setFeatured(false);
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setName(p.name);
    setCategory(p.category);
    setDescription(p.description || '');
    setSku(p.sku || '');
    setMaterial(p.material || '');
    setDimensions(p.dimensions || '');
    setStrapType(p.strapType || '');
    setColors(p.colors || '');
    setColorVariants(
      (p.colorVariants || []).map((v) => ({
        color: v.color,
        image: v.image || '',
        stock: typeof v.stock === 'number' ? String(v.stock) : '',
      }))
    );
    setActiveVariantPresetIdx(null);
    setCapacity(p.capacity || '');
    setPrice(p.price);
    setOfferPrice(p.offerPrice || 0);
    setCost(productCosts[p.id] || 0);
    setStock(p.stock);
    setLowStockThreshold(p.lowStockThreshold || 3);
    setImg1(p.images?.[0] || '');
    setImg2(p.images?.[1] || '');
    setImg3(p.images?.[2] || '');
    setActivePhotoSlot(1);
    setActive(p.active);
    setFeatured(p.featured);
    setShowForm(true);
  }

  function applyPresetImage(url: string) {
    if (activePhotoSlot === 1) setImg1(url);
    else if (activePhotoSlot === 2) setImg2(url);
    else setImg3(url);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      onNotify('Product name must be at least 2 characters.', 'error');
      return;
    }
    if (price <= 0) {
      onNotify('Enter a valid retail price.', 'error');
      return;
    }

    const preparedVariants: ProductColorVariant[] = colorVariants
      .map((v) => {
        const cleanColor = v.color.trim().slice(0, 40);
        if (!cleanColor) return null;
        const cleanImg = v.image.trim();
        const hasStock = v.stock.trim() !== '';
        const parsedStock = hasStock ? Math.max(0, Math.floor(Number(v.stock) || 0)) : undefined;
        const variant: ProductColorVariant = {
          color: cleanColor,
          image: cleanImg,
          ...(parsedStock !== undefined ? { stock: parsedStock } : {}),
        };
        return variant;
      })
      .filter((v): v is ProductColorVariant => v !== null)
      .slice(0, 12);

    const effectiveColors =
      preparedVariants.length > 0
        ? preparedVariants.map((v) => v.color).join(', ').slice(0, 160)
        : colors;

    const effectiveStock = hasVariantStock ? summedVariantStock : stock;

    setSaving(true);
    try {
      await saveProduct({
        id: editingId || undefined,
        name,
        category,
        description,
        sku,
        material,
        dimensions,
        strapType,
        colors: effectiveColors,
        colorVariants: preparedVariants,
        capacity,
        price,
        offerPrice,
        cost,
        stock: effectiveStock,
        lowStockThreshold,
        images: [img1, img2, img3],
        active,
        featured,
      });
      await onRefresh();
      onNotify(editingId ? 'Product updated.' : 'Product added to catalog.', 'success');
      resetForm();
      setShowForm(false);
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(p: Product) {
    try {
      await deleteProduct(p.id, p.name);
      setConfirmDeleteId(null);
      await onRefresh();
      onNotify(`Deleted ${p.name}.`, 'info');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    }
  }

  async function handleSaveStock() {
    if (Object.keys(stockEdits).length === 0) {
      onNotify('No stock changes to save.', 'info');
      return;
    }
    setSaving(true);
    try {
      await bulkUpdateStock(stockEdits);
      await onRefresh();
      setStockEdits({});
      onNotify('Stock levels updated.', 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSeedStarter() {
    setSeeding(true);
    try {
      const count = await seedStarterCatalog();
      await onRefresh();
      if (count > 0) {
        onNotify(`Loaded ${count} starter bags and default shop settings.`, 'success');
      } else {
        onNotify('Catalog already contains products.', 'info');
      }
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900">Products &amp; Stock</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Add new bags anytime. Wholesale costs are isolated from the public storefront.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex p-1 bg-neutral-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('catalog')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'catalog' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('stock');
                setStockEdits({});
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'stock' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              Quick Stock
            </button>
          </div>
          {isAdmin && mode === 'catalog' && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {/* Add/Edit Form */}
      {isAdmin && showForm && mode === 'catalog' && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-neutral-900">
            {editingId ? 'Edit Product' : 'Add New Product'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Classic Leather Tote"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Category *</label>
              <input
                type="text"
                list="ms-product-cats"
                required
                maxLength={60}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
              <datalist id="ms-product-cats">
                <option value="Handbags" />
                <option value="Backpacks" />
                <option value="Wallets" />
                <option value="Travel Bags" />
                <option value="Accessories" />
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Description</label>
            <textarea
              rows={2}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Overview, styling notes, craftsmanship..."
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>

          {/* Bag Specifications */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 rounded-xl bg-[#faf8f5] border border-neutral-200">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Material</label>
              <input
                type="text"
                maxLength={120}
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="e.g. Pebbled vegan leather"
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Dimensions</label>
              <input
                type="text"
                maxLength={120}
                value={dimensions}
                onChange={(e) => setDimensions(e.target.value)}
                placeholder="e.g. 34 × 26 × 13 cm"
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Strap Style</label>
              <input
                type="text"
                maxLength={120}
                value={strapType}
                onChange={(e) => setStrapType(e.target.value)}
                placeholder="e.g. Detachable shoulder strap"
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Colors (comma-separated)
              </label>
              <input
                type="text"
                maxLength={160}
                value={
                  colorVariants.length > 0
                    ? colorVariants
                        .map((v) => v.color.trim())
                        .filter(Boolean)
                        .join(', ')
                    : colors
                }
                disabled={colorVariants.length > 0}
                onChange={(e) => setColors(e.target.value)}
                placeholder="e.g. Obsidian Black, Espresso"
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg disabled:bg-neutral-100 disabled:text-neutral-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Capacity / What Fits
              </label>
              <input
                type="text"
                maxLength={160}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder='e.g. Fits 13" laptop, wallet, phone, cosmetics pouch'
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
              />
            </div>
          </div>

          {/* Color Variants Builder (Same Price) */}
          <div className="p-4 rounded-xl bg-white border border-neutral-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h4 className="text-xs font-semibold text-neutral-900 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#9a7420]" />
                  <span>Color Options (Same Price)</span>
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Add multiple colors for this bag under one price. Customers can tap each color to see its photo and select it when ordering.
                </p>
              </div>
              <button
                type="button"
                onClick={() => addColorVariantRow('')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Color</span>
              </button>
            </div>

            {/* Quick-add color chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-neutral-400 mr-0.5">Quick add:</span>
              {QUICK_COLORS.map((c) => {
                const alreadyAdded = colorVariants.some(
                  (v) => v.color.trim().toLowerCase() === c.toLowerCase()
                );
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => addColorVariantRow(c)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-lg border border-neutral-200 bg-[#faf8f5] hover:border-neutral-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: getColorSwatchHex(c) }}
                      aria-hidden="true"
                    />
                    <span>+ {c}</span>
                  </button>
                );
              })}
            </div>

            {colorVariants.length > 0 && (
              <div className="space-y-2.5 pt-1">
                {colorVariants.map((variant, idx) => {
                  const previewUrl = safeUrl(variant.image || '');
                  const pickerOpen = activeVariantPresetIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-[#faf8f5] border border-neutral-200 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                        <div className="sm:col-span-3 flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-full border border-black/20 shrink-0 shadow-xs"
                            style={{ backgroundColor: getColorSwatchHex(variant.color) }}
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            maxLength={40}
                            value={variant.color}
                            onChange={(e) => updateColorVariantRow(idx, { color: e.target.value })}
                            placeholder="Color (e.g. Black)"
                            aria-label={`Color name row ${idx + 1}`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg"
                          />
                        </div>

                        <div className="sm:col-span-6 flex items-center gap-2">
                          <div className="w-8 h-8 rounded-md bg-[#efeae0] border border-neutral-200 overflow-hidden shrink-0 flex items-center justify-center">
                            {previewUrl ? (
                              <img
                                src={previewUrl}
                                alt={variant.color || `Color ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-neutral-400" />
                            )}
                          </div>
                          <input
                            type="text"
                            value={variant.image}
                            onChange={(e) => updateColorVariantRow(idx, { image: e.target.value })}
                            placeholder="Color photo URL (optional — https://...)"
                            aria-label={`Photo URL for color ${idx + 1}`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => setActiveVariantPresetIdx(pickerOpen ? null : idx)}
                            title="Pick built-in photo"
                            className={`px-2 py-1.5 text-[11px] font-medium border rounded-lg cursor-pointer whitespace-nowrap shrink-0 ${
                              pickerOpen
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                            }`}
                          >
                            Pick
                          </button>
                        </div>

                        <div className="sm:col-span-3 flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100000}
                            value={variant.stock}
                            onChange={(e) => updateColorVariantRow(idx, { stock: e.target.value })}
                            placeholder="Stock (opt.)"
                            aria-label={`Stock for color ${idx + 1}`}
                            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-neutral-300 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => removeColorVariantRow(idx)}
                            aria-label={`Remove color ${variant.color || idx + 1}`}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {pickerOpen && (
                        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-neutral-200/80">
                          {PRESET_IMAGES.map((preset) => (
                            <button
                              key={preset.url}
                              type="button"
                              onClick={() => {
                                updateColorVariantRow(idx, { image: preset.url });
                                setActiveVariantPresetIdx(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] bg-white border border-neutral-200 rounded-lg hover:border-neutral-400 cursor-pointer"
                            >
                              <img
                                src={safeUrl(preset.url)}
                                alt={preset.label}
                                className="w-4 h-4 rounded object-cover"
                              />
                              <span>{preset.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {hasVariantStock && (
                  <p className="text-[11px] text-emerald-700 font-medium">
                    Total stock will automatically be saved as {summedVariantStock} (sum of color stocks).
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">SKU</label>
              <input
                type="text"
                maxLength={40}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Price (Rs) *</label>
              <input
                type="number"
                required
                min={0}
                value={price}
                onChange={(e) => setPrice(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Offer Price</label>
              <input
                type="number"
                min={0}
                value={offerPrice}
                onChange={(e) => setOfferPrice(Number(e.target.value) || 0)}
                placeholder="0 = none"
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Cost (Private)
              </label>
              <input
                type="number"
                min={0}
                value={cost}
                onChange={(e) => setCost(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                {hasVariantStock ? 'Stock (Auto)' : 'Stock'}
              </label>
              <input
                type="number"
                min={0}
                disabled={hasVariantStock}
                value={hasVariantStock ? summedVariantStock : stock}
                onChange={(e) => setStock(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg disabled:bg-neutral-100 disabled:text-neutral-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Low Alert</label>
              <input
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-neutral-600">
                Real Photos (paste direct HTTPS URLs or click a built-in photo for Slot {activePhotoSlot})
              </label>
              <div className="flex items-center gap-1 p-0.5 bg-neutral-100 rounded-lg text-[11px]">
                {([1, 2, 3] as Array<1 | 2 | 3>).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setActivePhotoSlot(slot)}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      activePhotoSlot === slot
                        ? 'bg-neutral-900 text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    Photo {slot}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={img1}
                onFocus={() => setActivePhotoSlot(1)}
                onChange={(e) => setImg1(e.target.value)}
                placeholder="Photo 1 — Primary / Lifestyle (https://...)"
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
              <input
                type="text"
                value={img2}
                onFocus={() => setActivePhotoSlot(2)}
                onChange={(e) => setImg2(e.target.value)}
                placeholder="Photo 2 — Hover / Studio (optional)"
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
              <input
                type="text"
                value={img3}
                onFocus={() => setActivePhotoSlot(3)}
                onChange={(e) => setImg3(e.target.value)}
                placeholder="Photo 3 — Detail shot (optional)"
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {PRESET_IMAGES.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => applyPresetImage(preset.url)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-neutral-200 rounded-lg hover:border-neutral-400 cursor-pointer"
                >
                  <img
                    src={safeUrl(preset.url)}
                    alt={preset.label}
                    className="w-5 h-5 rounded object-cover"
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-neutral-200">
            <div className="flex gap-5 text-xs text-neutral-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-neutral-900"
                />
                <span>Visible on storefront</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="accent-neutral-900"
                />
                <span>Featured first</span>
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
                className="px-4 py-2 text-xs font-medium border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editingId ? 'Update Product' : 'Save Product'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Quick Stock Editor */}
      {mode === 'stock' ? (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-neutral-100">
            {products.map((p) => {
              const currentVal = stockEdits[p.id] ?? p.stock;
              const isLow = currentVal <= p.lowStockThreshold;
              return (
                <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-900">{p.name}</p>
                    <p className={`text-xs ${isLow ? 'text-rose-600' : 'text-neutral-500'}`}>
                      {p.category} · {isLow ? 'Low stock' : 'In stock'}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={currentVal}
                    onChange={(e) =>
                      setStockEdits((prev) => ({
                        ...prev,
                        [p.id]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-24 px-3 py-1.5 text-sm font-mono tabular-nums text-right border border-neutral-300 rounded-lg"
                  />
                </div>
              );
            })}
            {products.length === 0 && (
              <div className="p-10 text-center text-sm text-neutral-500">No products yet.</div>
            )}
          </div>
          {products.length > 0 && (
            <div className="px-5 py-4 bg-neutral-50 border-t border-neutral-200 flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveStock}
                className="inline-flex items-center gap-2 px-5 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
              >
                <PackageCheck className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Stock Updates'}</span>
              </button>
            </div>
          )}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-xl p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto" strokeWidth={1.25} />
          <div>
            <h3 className="text-base font-semibold text-neutral-900">Your catalog is empty</h3>
            <p className="text-sm text-neutral-500 mt-1">
              Add your first bag manually, or load 4 sample studio bags to launch the storefront immediately.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedStarter}
              className="px-5 py-2.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
            >
              {seeding ? 'Loading Starter Bags...' : 'Load 4 Starter Bags'}
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium text-right">Price</th>
                  {isAdmin && <th className="px-4 py-3 font-medium text-right">Cost / Profit</th>}
                  <th className="px-4 py-3 font-medium text-right">Stock</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {isAdmin && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {products.map((p) => {
                  const effective = getEffectivePrice(p);
                  const onSale = hasActiveOffer(p);
                  const unitCost = productCosts[p.id] || 0;
                  const profit = effective - unitCost;
                  const img = safeUrl(p.images?.[0] || '');
                  const low = p.stock <= p.lowStockThreshold;
                  return (
                    <tr key={p.id} className="hover:bg-neutral-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-lg bg-[#f2efea] overflow-hidden shrink-0 flex items-center justify-center">
                            {img ? (
                              <img
                                src={img}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ShoppingBag className="w-5 h-5 text-neutral-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-neutral-900 truncate">{p.name}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <p className="text-xs text-neutral-400 truncate">
                                {p.sku && <span className="font-mono">{p.sku}</span>}
                                {p.sku && (p.colors || p.material) ? ' · ' : ''}
                                {p.colors || p.material || ''}
                              </p>
                              {p.colorVariants && p.colorVariants.length > 0 && (
                                <span className="inline-flex items-center gap-1 shrink-0">
                                  {p.colorVariants.slice(0, 6).map((cv) => (
                                    <span
                                      key={cv.color}
                                      title={
                                        typeof cv.stock === 'number'
                                          ? `${cv.color} (${cv.stock} in stock)`
                                          : cv.color
                                      }
                                      className="w-3 h-3 rounded-full border border-black/20"
                                      style={{ backgroundColor: getColorSwatchHex(cv.color) }}
                                    />
                                  ))}
                                  {p.colorVariants.length > 6 && (
                                    <span className="text-[10px] text-neutral-400">
                                      +{p.colorVariants.length - 6}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-600">{p.category}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <p className="font-semibold text-neutral-900">{formatRs(effective)}</p>
                        {onSale && (
                          <p className="text-xs text-neutral-400 line-through">
                            {formatRs(p.price)}
                          </p>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right tabular-nums text-xs">
                          <p className="text-neutral-500">Cost {formatRs(unitCost)}</p>
                          <p className="text-emerald-700 font-medium">+{formatRs(profit)}</p>
                        </td>
                      )}
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums text-sm ${
                          low ? 'text-rose-700 font-semibold' : 'text-neutral-900'
                        }`}
                      >
                        {p.stock}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-600">
                        {p.active ? 'Published' : 'Hidden'}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {confirmDeleteId === p.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(p)}
                                  className="px-2.5 py-1 text-xs font-medium bg-rose-700 text-white rounded-md hover:bg-rose-800 cursor-pointer whitespace-nowrap"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-md hover:bg-neutral-50 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEdit(p)}
                                  aria-label={`Edit ${p.name}`}
                                  className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(p.id)}
                                  aria-label={`Delete ${p.name}`}
                                  className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
