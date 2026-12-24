import { useEffect, useMemo, useState } from 'react';
import { X, Minus, Plus, ShoppingBag, MessageCircle } from 'lucide-react';
import { Product, ProductColorVariant } from '../../types';
import {
  formatRs,
  getColorSwatchHex,
  getEffectivePrice,
  hasActiveOffer,
  safeUrl,
} from '../../utils/formatters';
import { WhatsAppOrderForm } from './WhatsAppOrderForm';

interface ProductModalProps {
  product: Product | null;
  initialColor?: string;
  shopName: string;
  whatsappNumber: string;
  deliveryFee: number;
  onClose: () => void;
  onAddToCart: (product: Product, qty: number, color?: string, imageOverride?: string) => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function ProductModal({
  product,
  initialColor,
  shopName,
  whatsappNumber,
  deliveryFee,
  onClose,
  onAddToCart,
  onNotify,
}: ProductModalProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [selectedColor, setSelectedColor] = useState('');
  const [waFormOpen, setWaFormOpen] = useState(false);

  const colorChoices: ProductColorVariant[] = useMemo(() => {
    if (!product) return [];
    if (product.colorVariants && product.colorVariants.length > 0) {
      return product.colorVariants;
    }
    if (!product.colors) return [];
    return product.colors
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => ({ color: c, image: '' }));
  }, [product]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const list: string[] = [];
    for (const v of product.colorVariants || []) {
      const url = safeUrl(v.image);
      if (url && !list.includes(url)) list.push(url);
    }
    for (const img of product.images || []) {
      const url = safeUrl(img);
      if (url && !list.includes(url)) list.push(url);
    }
    return list;
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const matched = initialColor
      ? colorChoices.find((c) => c.color.toLowerCase() === initialColor.toLowerCase())
      : undefined;
    const startingChoice = matched || colorChoices[0];
    setSelectedColor(startingChoice?.color || '');
    const startUrl = safeUrl(startingChoice?.image || '');
    const startIdx = startUrl ? galleryImages.indexOf(startUrl) : -1;
    setSelectedIdx(startIdx >= 0 ? startIdx : 0);
    setQty(1);
    setWaFormOpen(false);
  }, [product?.id, initialColor, colorChoices, galleryImages]);

  if (!product) return null;

  const activeImg = galleryImages[selectedIdx] || '';
  const activeVariant = colorChoices.find((c) => c.color === selectedColor);
  const availableStock =
    typeof activeVariant?.stock === 'number' ? activeVariant.stock : product.stock;
  const priceNow = getEffectivePrice(product);
  const onSale = hasActiveOffer(product);
  const outOfStock = availableStock <= 0;

  const specs = [
    { label: 'Material', value: product.material },
    { label: 'Dimensions', value: product.dimensions },
    { label: 'Strap', value: product.strapType },
    { label: 'Capacity', value: product.capacity },
  ].filter((s) => Boolean(s.value && s.value.trim()));

  return (
    <>
      <div
        className="fixed inset-0 z-[120] bg-neutral-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
      >
        <div
          className="w-full max-w-4xl bg-[#faf8f5] rounded-t-2xl sm:rounded-2xl overflow-hidden border border-[#e4ddd0] max-h-[92dvh] overflow-y-auto relative shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product view"
            className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-10 w-9 h-9 rounded-full bg-white/95 border border-[#e4ddd0] flex items-center justify-center text-neutral-700 hover:text-neutral-950 cursor-pointer shadow-sm"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="grid grid-cols-1 md:grid-cols-2 items-stretch">
            {/* Gallery */}
            <div className="bg-[#efeae0] flex flex-col justify-between p-4 md:p-6">
              <div className="aspect-square w-full overflow-hidden rounded-xl bg-[#e6dfd2] flex items-center justify-center">
                {activeImg ? (
                  <img
                    src={activeImg}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ShoppingBag className="w-16 h-16 text-neutral-400" strokeWidth={1.25} />
                )}
              </div>
              {galleryImages.length > 1 && (
                <div className="flex flex-wrap gap-2.5 mt-4 justify-center">
                  {galleryImages.map((src, idx) => (
                    <button
                      key={src + idx}
                      type="button"
                      onClick={() => {
                        setSelectedIdx(idx);
                        const matchVar = colorChoices.find((c) => safeUrl(c.image) === src);
                        if (matchVar) setSelectedColor(matchVar.color);
                      }}
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden border-2 cursor-pointer transition-all ${
                        idx === selectedIdx
                          ? 'border-[#121110] ring-1 ring-[#c9a24b]'
                          : 'border-transparent opacity-65 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={src}
                        alt={`${product.name} view ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Luxury Purchase & Specs Column */}
            <div className="p-6 md:p-8 flex flex-col justify-between gap-6 bg-white">
              <div>
                <div className="text-[11px] uppercase tracking-[0.16em] text-[#9a7420] font-medium flex items-center gap-2 mb-2">
                  <span>{product.category}</span>
                  {product.sku && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-neutral-500">{product.sku}</span>
                    </>
                  )}
                </div>

                <h2
                  id="product-modal-title"
                  className="font-display text-3xl md:text-4xl font-medium text-[#121110] leading-tight mb-3"
                >
                  {product.name}
                </h2>

                <div className="flex items-baseline gap-3 mb-4 tabular-nums">
                  <span className="text-2xl font-semibold text-[#121110]">
                    {formatRs(priceNow)}
                  </span>
                  {onSale && (
                    <span className="text-base text-neutral-400 line-through">
                      {formatRs(product.price)}
                    </span>
                  )}
                  <span
                    className={`ml-auto text-xs font-medium ${
                      outOfStock ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {outOfStock ? 'Sold out' : `${availableStock} available`}
                  </span>
                </div>

                <p className="text-sm text-neutral-600 leading-relaxed mb-5">
                  {product.description ||
                    'Carefully curated for durability, timeless silhouette, and everyday versatility.'}
                </p>

                {/* Color Selection */}
                {colorChoices.length > 0 && (
                  <div className="mb-5">
                    <p className="text-xs font-medium text-neutral-700 mb-2">
                      Color:{' '}
                      <span className="text-[#121110] font-semibold">
                        {selectedColor || colorChoices[0]?.color}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {colorChoices.map((choice) => {
                        const isSelected = selectedColor === choice.color;
                        const choiceOut = typeof choice.stock === 'number' && choice.stock <= 0;
                        return (
                          <button
                            key={choice.color}
                            type="button"
                            onClick={() => {
                              setSelectedColor(choice.color);
                              const choiceImg = safeUrl(choice.image);
                              if (choiceImg) {
                                const found = galleryImages.indexOf(choiceImg);
                                if (found >= 0) setSelectedIdx(found);
                              }
                              if (typeof choice.stock === 'number' && choice.stock > 0) {
                                setQty((q) => Math.min(q, choice.stock!));
                              } else {
                                setQty(1);
                              }
                            }}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#121110] text-[#f6f1e7] border-[#121110]'
                                : 'bg-white text-neutral-700 border-[#d9d0c1] hover:border-[#9a7420]'
                            } ${choiceOut ? 'opacity-60' : ''}`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: getColorSwatchHex(choice.color) }}
                              aria-hidden="true"
                            />
                            <span className={choiceOut ? 'line-through' : ''}>{choice.color}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Bag Details / Specifications */}
                {specs.length > 0 && (
                  <div className="border-t border-[#e5dfd3] pt-4 space-y-2.5">
                    <p className="text-[11px] uppercase tracking-[0.16em] font-semibold text-neutral-500">
                      Bag Details
                    </p>
                    <dl className="divide-y divide-[#f0ebe2] text-xs">
                      {specs.map((spec) => (
                        <div key={spec.label} className="py-2 flex justify-between gap-4">
                          <dt className="text-neutral-500 shrink-0">{spec.label}</dt>
                          <dd className="text-right font-medium text-neutral-900">
                            {spec.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                <div className="border-t border-[#e5dfd3] pt-3 mt-3 text-xs text-neutral-500 space-y-1">
                  <p>Island-wide Cash on Delivery · 24–48h tracked dispatch.</p>
                </div>
              </div>

              <div className="space-y-2.5">
                {!outOfStock && (
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-sm font-medium text-neutral-700">Quantity</span>
                    <div className="inline-flex items-center border border-[#d9d0c1] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setQty((q) => Math.max(1, q - 1))}
                        aria-label="Decrease quantity"
                        className="w-10 h-10 flex items-center justify-center text-neutral-700 hover:bg-neutral-100 rounded-l-lg cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-10 text-center text-sm font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQty((q) => Math.min(availableStock, q + 1))}
                        aria-label="Increase quantity"
                        className="w-10 h-10 flex items-center justify-center text-neutral-700 hover:bg-neutral-100 rounded-r-lg cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToCart(
                      product,
                      qty,
                      selectedColor || undefined,
                      safeUrl(activeVariant?.image || '') || activeImg || undefined
                    );
                    onClose();
                  }}
                  className="w-full py-3.5 px-6 bg-[#121110] text-[#f6f1e7] text-sm font-medium rounded-lg hover:bg-[#26231f] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {outOfStock ? 'Sold Out' : `Add to Bag — ${formatRs(priceNow * qty)}`}
                </button>

                {!outOfStock && (
                  <button
                    type="button"
                    onClick={() => setWaFormOpen(true)}
                    className="w-full py-3 px-6 border border-[#c9a24b] text-[#121110] text-sm font-medium rounded-lg hover:bg-[#faf4e4] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 text-[#9a7420]" />
                    <span>Order / Copy for WhatsApp</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <WhatsAppOrderForm
        open={waFormOpen}
        onClose={() => setWaFormOpen(false)}
        whatsappNumber={whatsappNumber}
        shopName={shopName}
        deliveryFee={deliveryFee}
        items={[
          {
            name: product.name,
            qty,
            unitPrice: priceNow,
            color: selectedColor || undefined,
          },
        ]}
        onNotify={onNotify}
      />
    </>
  );
}
