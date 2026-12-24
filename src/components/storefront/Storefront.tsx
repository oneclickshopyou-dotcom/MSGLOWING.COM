import { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  ArrowRight,
  Search,
  Menu,
  X,
  ShieldCheck,
  Truck,
  Sparkles,
} from 'lucide-react';
import { CartItem, Product, StorefrontSettings } from '../../types';
import {
  buildWhatsAppUrl,
  formatRs,
  getCartItemKey,
  getColorSwatchHex,
  getEffectivePrice,
  hasActiveOffer,
  safeUrl,
} from '../../utils/formatters';
import { PWAInstallButton } from '../PWAInstallButton';
import { WhatsAppIcon, FacebookIcon } from '../BrandIcons';
import { ProductModal } from './ProductModal';
import { CartDrawer } from './CartDrawer';
import { OrderTrackerSection } from './OrderTrackerSection';

const HERO_IMAGE = './src/assets/images/ms_glowing_hero_cover_1798123556884.jpg';
const BRAND_LOGO = './assets/aistudio/icon_c6e90e2b.png';
const DEVELOPER_NAME = 'Prabhahth Sudarsha';
const DEVELOPER_PHONE_DISPLAY = '071 3422529';
const DEVELOPER_PHONE_RAW = '0713422529';

interface StorefrontProps {
  products: Product[];
  loading: boolean;
  settings: StorefrontSettings;
  onOpenAdmin: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function Storefront({
  products,
  loading,
  settings,
  onOpenAdmin,
  onNotify,
}: StorefrontProps) {
  const [activeCategory, setActiveCategory] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedInitialColor, setSelectedInitialColor] = useState<string>('');
  const [cardActiveColor, setCardActiveColor] = useState<Record<string, string>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('ms_glowing_cart_v2');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('ms_glowing_cart_v2', JSON.stringify(cart));
    } catch {
      // Ignore storage errors
    }
  }, [cart]);

  // Dynamic Schema.org Product ItemList JSON-LD for Google SEO
  useEffect(() => {
    if (!products.length) return;
    const scriptId = 'ms-glowing-products-jsonld';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    const structuredData = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${settings.shopName} Luxury Bag Collection`,
      itemListElement: products.slice(0, 20).map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Product',
          name: product.name,
          description: product.description || `${product.name} from ${settings.shopName}`,
          category: product.category,
          sku: product.sku || product.id,
          ...(product.material ? { material: product.material } : {}),
          ...(product.colors ? { color: product.colors } : {}),
          ...(product.images?.[0] ? { image: product.images[0] } : {}),
          offers: {
            '@type': 'Offer',
            priceCurrency: 'LKR',
            price: getEffectivePrice(product),
            availability:
              product.stock > 0
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
          },
        },
      })),
    };
    script.textContent = JSON.stringify(structuredData);
    return () => {
      script?.remove();
    };
  }, [products, settings.shopName]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
    return ['All', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products
      .filter((p) => activeCategory === 'All' || p.category === activeCategory)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.material || '').toLowerCase().includes(q) ||
          (p.colors || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [products, activeCategory, searchTerm]);

  const showColorsAsCards = settings.showColorsAsCards !== false;

  const displayCards = useMemo(() => {
    if (!showColorsAsCards) {
      return filteredProducts.map((product) => ({
        key: product.id,
        product,
        variantColor: '',
        variantImage: '',
        variantStock: undefined as number | undefined,
        isSplitCard: false,
      }));
    }

    const q = searchTerm.trim().toLowerCase();
    const out: Array<{
      key: string;
      product: Product;
      variantColor: string;
      variantImage: string;
      variantStock: number | undefined;
      isSplitCard: boolean;
    }> = [];

    for (const product of filteredProducts) {
      const variants = product.colorVariants || [];
      if (variants.length <= 1) {
        out.push({
          key: product.id,
          product,
          variantColor: variants[0]?.color || '',
          variantImage: variants[0]?.image || '',
          variantStock: variants[0]?.stock,
          isSplitCard: false,
        });
        continue;
      }

      const productFieldsMatch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        (product.material || '').toLowerCase().includes(q) ||
        (product.description || '').toLowerCase().includes(q);

      const matchingVariants = productFieldsMatch
        ? variants
        : variants.filter((v) => v.color.toLowerCase().includes(q));

      const finalVariants = matchingVariants.length > 0 ? matchingVariants : variants;

      for (const v of finalVariants) {
        out.push({
          key: `${product.id}::${v.color.toLowerCase()}`,
          product,
          variantColor: v.color,
          variantImage: v.image || '',
          variantStock: v.stock,
          isSplitCard: true,
        });
      }
    }

    return out;
  }, [filteredProducts, showColorsAsCards, searchTerm]);

  const gridClass =
    displayCards.length === 1
      ? 'grid grid-cols-1 max-w-sm mx-auto gap-6'
      : displayCards.length === 2
        ? 'grid grid-cols-2 max-w-2xl mx-auto gap-x-3.5 gap-y-7 sm:gap-x-6 sm:gap-y-10'
        : displayCards.length === 3
          ? 'grid grid-cols-2 lg:grid-cols-3 max-w-5xl mx-auto gap-x-3.5 gap-y-7 sm:gap-x-6 sm:gap-y-10'
          : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-x-5 sm:gap-y-10 lg:gap-x-7 lg:gap-y-12';

  const totalBagCount = cart.reduce((sum, item) => sum + item.qty, 0);

  function addToCart(product: Product, qty: number, color?: string, imageOverride?: string) {
    const cleanColor = color?.trim() || undefined;
    const variant = cleanColor
      ? (product.colorVariants || []).find(
          (v) => v.color.trim().toLowerCase() === cleanColor.toLowerCase()
        )
      : undefined;
    const maxStock =
      typeof variant?.stock === 'number' ? variant.stock : product.stock;
    const itemKey = getCartItemKey({ productId: product.id, color: cleanColor });

    setCart((prev) => {
      const existing = prev.find((i) => getCartItemKey(i) === itemKey);
      const effectivePrice = getEffectivePrice(product);
      const image = imageOverride || safeUrl(variant?.image || product.images?.[0] || '');
      if (existing) {
        const nextQty = Math.min(maxStock, existing.qty + qty);
        return prev.map((i) =>
          getCartItemKey(i) === itemKey
            ? { ...i, qty: nextQty, price: effectivePrice, maxStock, image }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          ...(cleanColor ? { color: cleanColor } : {}),
          price: effectivePrice,
          image,
          qty: Math.min(maxStock, qty),
          maxStock,
        },
      ];
    });
    onNotify(
      `${product.name}${cleanColor ? ` (${cleanColor})` : ''} added to your bag.`,
      'success'
    );
    setCartOpen(true);
  }

  function updateQty(cartKey: string, nextQty: number) {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((i) => getCartItemKey(i) !== cartKey));
      return;
    }
    setCart((prev) =>
      prev.map((i) => (getCartItemKey(i) === cartKey ? { ...i, qty: nextQty } : i))
    );
  }

  function removeItem(cartKey: string) {
    setCart((prev) => prev.filter((i) => getCartItemKey(i) !== cartKey));
  }

  const navLinks = [
    { href: '#collection', label: 'Collection' },
    { href: '#track', label: 'Track Order' },
    { href: '#about', label: 'Atelier' },
    { href: '#contact', label: 'Contact' },
  ];

  return (
    <div className="min-h-screen bg-[#faf8f5] text-[#141311] flex flex-col overflow-x-clip">
      {/* Subtle Top Announcement Strip */}
      <div className="bg-[#121110] text-[#e8d9b5] border-b border-[#c9a24b]/20 text-[10px] sm:text-[11px] tracking-[0.14em] uppercase text-center py-2 px-4">
        Island-wide Cash on Delivery · 24–48h Tracked Dispatch · All 25 Districts
      </div>

      {/* Responsive Sticky Top Bar */}
      <header className="sticky top-0 z-50 bg-[#faf8f5]/95 backdrop-blur-md border-b border-[#e5dfd3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-[72px] flex items-center justify-between gap-3 sm:gap-6">
          {/* Brand Logo */}
          <a
            href="#top"
            className="flex items-center gap-2.5 sm:gap-3 shrink-0 min-w-0 group"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#f5f5f5] border border-[#dfd8ca] overflow-hidden shrink-0 shadow-xs">
              <img
                src={BRAND_LOGO}
                alt={`${settings.shopName} logo`}
                className="w-full h-full object-cover scale-105"
              />
            </div>
            <div className="leading-tight min-w-0">
              <span className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#121110] flex items-center gap-1.5 whitespace-nowrap">
                <span>{settings.shopName}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#b8923a]" aria-hidden="true" />
              </span>
              <span className="hidden sm:block text-[10px] uppercase tracking-[0.18em] text-[#8c7a5b]">
                Luxury Bags · Sri Lanka
              </span>
            </div>
          </a>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-7 lg:gap-8 text-[13px] tracking-[0.04em] font-medium text-neutral-600">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="hover:text-[#121110] transition-colors whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="header" label="Install App" />
            </div>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="px-3 sm:px-4 py-2 bg-[#121110] text-[#f6f1e7] text-xs font-medium tracking-[0.03em] rounded-lg hover:bg-[#26231f] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 sm:gap-2 cursor-pointer tabular-nums border border-[#c9a24b]/30"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#d4b263]" />
              <span>Bag ({totalBagCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-9 h-9 rounded-lg border border-[#d9d0c1] bg-white flex items-center justify-center text-[#121110] hover:bg-[#f2ece0] cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#e5dfd3] bg-[#faf8f5] px-4 py-4 space-y-3 shadow-lg">
            <nav className="flex flex-col divide-y divide-[#ece5d8]">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 text-sm font-medium text-[#121110] hover:text-[#9a7420] flex items-center justify-between"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#9a7420]" />
                </a>
              ))}
            </nav>

            <div className="pt-2 flex flex-col gap-2">
              <PWAInstallButton variant="card" label="Install Mobile App" />
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={buildWhatsAppUrl(
                    settings.whatsappNumber,
                    'Hi MS Glowing! I would like to know more about your bag collection.'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 border border-[#c9a24b]/60 bg-white text-[#121110] text-xs font-medium rounded-lg flex items-center justify-center gap-1.5"
                >
                  <WhatsAppIcon className="w-4 h-4 text-[#25D366] shrink-0" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="py-2.5 px-3 border border-[#d9d0c1] bg-white text-[#121110] text-xs font-medium rounded-lg cursor-pointer"
                >
                  Staff Portal
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* Section 1: Luminous Ivory, Marble & Antique Gold Signature Hero */}
        <section className="relative bg-[#faf7f2] border-b border-[#e5dcc9] overflow-hidden group/hero">
          {/* Desktop Full-Bleed Animated Editorial Background */}
          <div className="hidden lg:block absolute inset-0 overflow-hidden pointer-events-none">
            <img
              src={HERO_IMAGE}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-right hero-ken-burns transition-transform duration-700 ease-out group-hover/hero:scale-[1.03]"
            />
            {/* Seamless warm ivory gradient ensuring crisp WCAG AA text legibility */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, #faf7f2 0%, rgba(250,247,242,0.97) 33%, rgba(250,247,242,0.72) 48%, rgba(250,247,242,0.08) 64%, rgba(250,247,242,0) 100%)',
              }}
            />
          </div>

          <div className="relative max-w-7xl mx-auto px-0 lg:px-8">
            {/* Mobile / Tablet Featured Bags Visual with Smooth Bottom Ivory Fade */}
            <div className="lg:hidden relative">
              <div className="relative w-full h-[330px] sm:h-[420px] overflow-hidden bg-[#f4efe7]">
                <img
                  src={HERO_IMAGE}
                  alt="MS Glowing signature crescent shoulder handbags in Black, Dusty Pink, and Pearl White with silk scarf bows"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-[72%_28%] hero-ken-burns"
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(250,247,242,0.02) 0%, rgba(250,247,242,0.06) 40%, rgba(250,247,242,0.68) 74%, #faf7f2 100%)',
                  }}
                />
              </div>
            </div>

            {/* Hero Editorial Copy & Primary Action (Overlaps faded image edge on mobile) */}
            <div className="relative z-10 -mt-20 sm:-mt-24 lg:mt-0 px-4 sm:px-6 lg:px-0 pb-7 sm:pb-10 lg:py-24 xl:py-28 lg:max-w-[500px] xl:max-w-[540px] flex flex-col items-center text-center lg:items-start lg:text-left justify-center space-y-3 sm:space-y-4 lg:space-y-5">
              <div className="hero-fade-up flex items-center gap-2 text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.2em] text-[#8d6b20]">
                <span>Modern Fashion for the Independent</span>
              </div>

              <h1 className="hero-fade-up hero-delay-1 font-display text-[2.1rem] sm:text-[2.75rem] lg:text-[3.75rem] xl:text-[4.15rem] font-semibold leading-[1.04] tracking-tight text-balance text-[#1f1c18]">
                <span className="bg-gradient-to-r from-[#8f6a1c] via-[#b8923a] to-[#9c7624] bg-clip-text text-transparent">
                  The Signature
                </span>
                <br />
                <span>Handbag Collection</span>
              </h1>

              <p className="hero-fade-up hero-delay-2 text-[13px] sm:text-base text-[#4f483e] leading-relaxed max-w-sm sm:max-w-md">
                Discover the perfect blend of elegance and everyday style. Structured silk-scarf bags with island-wide Cash on Delivery.
              </p>

              {/* Subtle Interactive Shade Line */}
              <div className="hero-fade-up hero-delay-2 flex flex-wrap items-center justify-center lg:justify-start gap-x-3.5 gap-y-1.5 text-[11px] sm:text-xs text-[#5e5446]">
                {[
                  { label: 'Black', hex: '#1a1918' },
                  { label: 'Dusty Pink', hex: '#d49aa3' },
                  { label: 'Pearl White', hex: '#f7f6f2' },
                ].map((shade) => (
                  <a
                    key={shade.label}
                    href="#collection"
                    className="inline-flex items-center gap-1.5 hover:text-[#121110] transition-colors group"
                  >
                    <span
                      className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border border-black/25 shadow-xs transition-transform duration-200 group-hover:scale-125"
                      style={{ backgroundColor: shade.hex }}
                      aria-hidden="true"
                    />
                    <span>{shade.label}</span>
                  </a>
                ))}
              </div>

              <div className="hero-fade-up hero-delay-3 flex flex-row items-center justify-center lg:justify-start gap-3 sm:gap-5 pt-1 w-full lg:w-auto">
                <a
                  href="#collection"
                  className="btn-gold-shimmer inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-3 sm:py-3.5 bg-gradient-to-r from-[#9e7825] via-[#b8923a] to-[#a6802b] text-white text-xs sm:text-sm font-semibold tracking-[0.08em] uppercase rounded-full shadow-md shadow-[#8a661b]/25 hover:shadow-lg hover:shadow-[#8a661b]/35 hover:-translate-y-0.5 active:translate-y-0 transition-all whitespace-nowrap group"
                >
                  <span>Shop Now</span>
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </a>
                <a
                  href="#track"
                  className="inline-flex items-center justify-center py-2 px-1 text-xs sm:text-sm font-medium text-[#3b342b] hover:text-[#8f6a1c] underline underline-offset-4 decoration-[#c9a24b]/70 transition-colors whitespace-nowrap"
                >
                  Track an order
                </a>
              </div>

              {/* Clean Trust Strip */}
              <div className="hero-fade-up hero-delay-4 grid grid-cols-3 gap-3 sm:gap-4 pt-4 lg:pt-5 border-t border-[#e2d8c5] w-full max-w-sm sm:max-w-md">
                <div>
                  <p className="font-display text-lg sm:text-2xl font-semibold text-[#1f1c18] tabular-nums">
                    24–48h
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-[#6d6253]">Fast dispatch</p>
                </div>
                <div>
                  <p className="font-display text-lg sm:text-2xl font-semibold text-[#1f1c18]">
                    COD
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-[#6d6253]">Pay on delivery</p>
                </div>
                <div>
                  <p className="font-display text-lg sm:text-2xl font-semibold text-[#1f1c18] tabular-nums">
                    25
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-[#6d6253]">Districts covered</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Featured Product Collection */}
        <section id="collection" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 md:py-20">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6 mb-8 sm:mb-12 pb-5 sm:pb-6 border-b border-[#e5dfd3]">
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#9a7420]">
                Curated Catalog
              </p>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-medium text-[#121110]">
                Signature Collection
              </h2>
              <p className="text-xs sm:text-sm text-neutral-500 max-w-lg">
                Real dimensions, material details, and island-wide Cash on Delivery on every piece.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto min-w-0">
              <div className="relative w-full sm:w-60 shrink-0">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search style, color, material..."
                  aria-label="Search bags"
                  className="pl-9 pr-4 py-2.5 sm:py-2 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420] w-full"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#efeae0] rounded-lg overflow-x-auto no-scrollbar border border-[#e2dacb] max-w-full">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeCategory === cat
                        ? 'bg-[#121110] text-[#f6f1e7] shadow-sm'
                        : 'text-neutral-600 hover:text-[#121110]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-6">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="space-y-2.5 sm:space-y-3 animate-pulse">
                  <div className="aspect-square bg-[#ece6da] rounded-xl" />
                  <div className="h-3 bg-[#ece6da] rounded w-1/3" />
                  <div className="h-4 bg-[#ece6da] rounded w-3/4" />
                  <div className="h-4 bg-[#ece6da] rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : displayCards.length === 0 ? (
            <div className="py-16 sm:py-20 px-4 text-center bg-white border border-[#e5dfd3] rounded-2xl">
              <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-3" strokeWidth={1.25} />
              <h3 className="font-display text-2xl text-neutral-900 mb-1">
                {products.length === 0 ? 'Collection arriving soon' : 'No matching bags found'}
              </h3>
              <p className="text-sm text-neutral-500 max-w-md mx-auto">
                {products.length === 0
                  ? 'New pieces are being added to our catalog. Message us on WhatsApp for inquiries.'
                  : 'Try clearing your search or selecting another category.'}
              </p>
            </div>
          ) : (
            <div className={gridClass}>
              {displayCards.map((card) => {
                const { product, isSplitCard } = card;
                const variants = product.colorVariants || [];
                const activeColorName = isSplitCard
                  ? card.variantColor
                  : cardActiveColor[product.id] || card.variantColor || '';
                const activeVariant = activeColorName
                  ? variants.find((v) => v.color === activeColorName)
                  : undefined;
                const variantImg = safeUrl(
                  (isSplitCard ? card.variantImage : activeVariant?.image) || ''
                );
                const imgPrimary = variantImg || safeUrl(product.images?.[0] || '');
                const imgSecondary = variantImg ? '' : safeUrl(product.images?.[1] || '');
                const onSale = hasActiveOffer(product);
                const priceNow = getEffectivePrice(product);
                const effectiveStock = isSplitCard
                  ? typeof card.variantStock === 'number'
                    ? card.variantStock
                    : product.stock
                  : product.stock;
                const outOfStock = effectiveStock <= 0;

                return (
                  <article
                    key={card.key}
                    onClick={() => {
                      setSelectedInitialColor(activeColorName);
                      setSelectedProduct(product);
                    }}
                    className="group cursor-pointer flex flex-col bg-white rounded-2xl border border-[#ebe4d7] p-2 sm:p-2.5 hover:border-[#c9a24b]/70 hover:-translate-y-1 hover:shadow-xl hover:shadow-[#8a6a2a]/10 transition-all duration-300 ease-out"
                  >
                    <div className="aspect-square w-full overflow-hidden rounded-xl bg-[#efeae0] relative mb-2.5 sm:mb-3.5">
                      {imgPrimary ? (
                        <>
                          <img
                            src={imgPrimary}
                            alt={
                              activeColorName
                                ? `${product.name} - ${activeColorName}`
                                : product.name
                            }
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className={`w-full h-full object-cover transition-all duration-500 ${
                              imgSecondary
                                ? 'group-hover:opacity-0 group-hover:scale-[1.03]'
                                : 'group-hover:scale-[1.04]'
                            }`}
                          />
                          {imgSecondary && (
                            <img
                              src={imgSecondary}
                              alt={`${product.name} studio detail`}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="w-full h-full object-cover absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                            />
                          )}
                        </>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-400">
                          <ShoppingBag className="w-10 h-10 sm:w-12 sm:h-12" strokeWidth={1.25} />
                        </div>
                      )}
                      {onSale && !outOfStock && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#121110]/85 text-[#e8d9b5] text-[10px] font-medium tracking-wider uppercase backdrop-blur-xs">
                          Offer
                        </span>
                      )}
                      {outOfStock && (
                        <div className="absolute inset-0 bg-neutral-950/60 flex items-center justify-center text-white text-[11px] tracking-wider uppercase font-medium">
                          Sold Out
                        </div>
                      )}
                    </div>

                    <div className="px-1 pb-1 flex flex-col flex-1">
                      <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.12em] text-[#8c7a5b] truncate mb-0.5">
                        {product.category}
                      </p>

                      <h3 className="font-display text-base sm:text-xl font-semibold text-[#121110] group-hover:text-[#9a7420] transition-colors line-clamp-1 leading-snug">
                        {product.name}
                      </h3>

                      {isSplitCard ? (
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-neutral-700 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                              style={{ backgroundColor: getColorSwatchHex(activeColorName) }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{activeColorName}</span>
                          </span>
                          {variants.length > 1 && (
                            <span className="inline-flex items-center gap-1 shrink-0">
                              {variants.slice(0, 5).map((v) => (
                                <button
                                  key={v.color}
                                  type="button"
                                  title={`View ${v.color}`}
                                  aria-label={`View ${product.name} in ${v.color}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedInitialColor(v.color);
                                    setSelectedProduct(product);
                                  }}
                                  className={`w-2.5 h-2.5 rounded-full border cursor-pointer transition-transform hover:scale-125 ${
                                    v.color === activeColorName
                                      ? 'border-[#121110] scale-110'
                                      : 'border-black/20 opacity-60 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: getColorSwatchHex(v.color) }}
                                />
                              ))}
                            </span>
                          )}
                        </div>
                      ) : variants.length > 0 ? (
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          {variants.slice(0, 6).map((v) => {
                            const isSelected = activeColorName
                              ? activeColorName === v.color
                              : variants[0]?.color === v.color && !activeColorName;
                            return (
                              <button
                                key={v.color}
                                type="button"
                                title={
                                  typeof v.stock === 'number'
                                    ? `${v.color} (${v.stock > 0 ? `${v.stock} left` : 'Sold out'})`
                                    : v.color
                                }
                                aria-label={`Preview ${product.name} in ${v.color}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCardActiveColor((prev) => ({
                                    ...prev,
                                    [product.id]: v.color,
                                  }));
                                }}
                                className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                                  isSelected
                                    ? 'border-[#121110] ring-2 ring-[#c9a24b]/60 scale-110'
                                    : 'border-black/20 hover:scale-110'
                                }`}
                                style={{ backgroundColor: getColorSwatchHex(v.color) }}
                              />
                            );
                          })}
                          {variants.length > 6 && (
                            <span className="text-[10px] text-neutral-400">
                              +{variants.length - 6}
                            </span>
                          )}
                          <span className="text-[10px] text-neutral-500 ml-0.5 truncate">
                            {variants.length} {variants.length === 1 ? 'color' : 'colors'}
                          </span>
                        </div>
                      ) : (
                        (product.colors || product.material) && (
                          <p className="text-[11px] sm:text-xs text-neutral-500 line-clamp-1 mt-0.5">
                            {product.colors || product.material}
                          </p>
                        )
                      )}

                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums mt-auto pt-2.5 border-t border-[#f2ece0]">
                        <span className="text-xs sm:text-sm font-semibold text-[#121110]">
                          {formatRs(priceNow)}
                        </span>
                        {onSale && (
                          <span className="text-[11px] sm:text-xs text-neutral-400 line-through">
                            {formatRs(product.price)}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Atelier & Service Guarantees */}
        <section id="about" className="border-t border-[#e5dfd3] bg-[#f4efe6]/60">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-start">
              <div className="lg:col-span-5 space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#9a7420]">
                  The {settings.shopName} Standard
                </p>
                <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-medium text-[#121110] text-balance leading-[1.08]">
                  Crafted elegance, delivered straight to your door.
                </h2>
              </div>
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 pt-1">
                <div className="space-y-2 border-t border-[#c9a24b]/60 pt-4">
                  <Sparkles className="w-5 h-5 text-[#9a7420]" strokeWidth={1.6} />
                  <h3 className="font-display text-xl font-semibold text-[#121110]">
                    Inspected Finish
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    Every silhouette is checked for balanced stitching, brushed gold clasps, and everyday poise before dispatch.
                  </p>
                </div>
                <div className="space-y-2 border-t border-[#c9a24b]/60 pt-4">
                  <Truck className="w-5 h-5 text-[#9a7420]" strokeWidth={1.6} />
                  <h3 className="font-display text-xl font-semibold text-[#121110]">
                    Tracked Island-wide
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    24–48 hour courier dispatch covering all 25 districts with live waybill tracking right from this page.
                  </p>
                </div>
                <div className="space-y-2 border-t border-[#c9a24b]/60 pt-4">
                  <ShieldCheck className="w-5 h-5 text-[#9a7420]" strokeWidth={1.6} />
                  <h3 className="font-display text-xl font-semibold text-[#121110]">
                    Cash on Delivery
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    Order directly or via our copyable WhatsApp form without entering card details. Pay only upon arrival.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Order Status Lookup */}
        <OrderTrackerSection />
      </main>

      {/* Section 4: Contact & Footer */}
      <footer id="contact" className="bg-[#121110] text-neutral-200 border-t border-[#c9a24b]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 sm:gap-10">
          <div className="space-y-3.5 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[#f5f5f5] border border-[#c9a24b]/40 overflow-hidden shrink-0">
                <img
                  src={BRAND_LOGO}
                  alt={`${settings.shopName} logo`}
                  className="w-full h-full object-cover scale-105"
                />
              </div>
              <p className="font-display text-3xl text-white flex items-center gap-2">
                <span>{settings.shopName}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#c9a24b]" aria-hidden="true" />
              </p>
            </div>
            <p className="text-sm text-neutral-400 max-w-xs leading-relaxed">
              Luxury handbags, structured backpacks, and refined wallets delivered island-wide in Sri Lanka.
            </p>
            <div className="pt-1">
              <PWAInstallButton variant="card" label="Install MS Glowing App" />
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] uppercase tracking-[0.2em] font-medium text-[#d4b263]">
              Concierge
            </p>
            <div className="space-y-3 text-sm">
              <a
                href={buildWhatsAppUrl(
                  settings.whatsappNumber,
                  'Hi MS Glowing! I would like to know more about your bag collection.'
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors w-fit group"
              >
                <span className="w-8 h-8 rounded-lg bg-[#25D366]/15 border border-[#25D366]/35 flex items-center justify-center text-[#25D366] group-hover:bg-[#25D366] group-hover:text-white transition-colors shrink-0">
                  <WhatsAppIcon className="w-4 h-4" />
                </span>
                <span>WhatsApp · {settings.whatsappNumber}</span>
              </a>
              {settings.facebookUrl && (
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors w-fit group"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#1877F2]/15 border border-[#1877F2]/35 flex items-center justify-center text-[#4599ff] group-hover:bg-[#1877F2] group-hover:text-white transition-colors shrink-0">
                    <FacebookIcon className="w-4 h-4" />
                  </span>
                  <span>Facebook · {settings.shopName}</span>
                </a>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] uppercase tracking-[0.2em] font-medium text-[#d4b263]">
              Navigation
            </p>
            <div className="flex flex-col gap-2 text-sm text-neutral-300">
              <a href="#collection" className="hover:text-white transition-colors w-fit">
                Signature Collection
              </a>
              <a href="#track" className="hover:text-white transition-colors w-fit">
                Track Order
              </a>
              <a href="#about" className="hover:text-white transition-colors w-fit">
                Atelier Standard
              </a>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="text-left text-neutral-400 hover:text-[#d4b263] transition-colors w-fit cursor-pointer"
              >
                Staff Portal
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-24 sm:pb-6 sm:pr-44 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <p className="text-xs text-neutral-400">
              © {new Date().getFullYear()} {settings.shopName}. All rights reserved.
            </p>
            <a
              href={buildWhatsAppUrl(
                DEVELOPER_PHONE_RAW,
                `Hi ${DEVELOPER_NAME}, I saw your contact on the ${settings.shopName} website.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center sm:items-end gap-0.5 text-xs text-neutral-400 hover:text-[#d4b263] transition-colors leading-relaxed"
            >
              <span>
                Developed by <strong className="font-medium text-neutral-200">{DEVELOPER_NAME}</strong>
              </span>
              <span className="font-mono text-[11px] tracking-wide text-neutral-300 tabular-nums">
                {DEVELOPER_PHONE_DISPLAY}
              </span>
            </a>
          </div>
        </div>
      </footer>

      {/* Floating Quick-Access WhatsApp Button (Right Side) */}
      <a
        href={buildWhatsAppUrl(
          settings.whatsappNumber,
          `Hi ${settings.shopName}! I would like to inquire about your bags.`
        )}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Chat with ${settings.shopName} on WhatsApp`}
        title="Chat on WhatsApp"
        className="fixed right-4 sm:right-6 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 group flex items-center gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-full p-3.5 sm:pl-4 sm:pr-5 shadow-xl shadow-black/25 hover:scale-105 active:scale-95 transition-all"
      >
        <WhatsAppIcon className="w-6 h-6 shrink-0" />
        <span className="hidden sm:inline text-sm font-semibold tracking-tight whitespace-nowrap">
          WhatsApp
        </span>
      </a>

      <ProductModal
        product={selectedProduct}
        initialColor={selectedInitialColor}
        shopName={settings.shopName}
        whatsappNumber={settings.whatsappNumber}
        deliveryFee={settings.defaultDeliveryFee}
        onClose={() => {
          setSelectedProduct(null);
          setSelectedInitialColor('');
        }}
        onAddToCart={addToCart}
        onNotify={onNotify}
      />

      <CartDrawer
        open={cartOpen}
        cart={cart}
        settings={settings}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateQty}
        onRemoveItem={removeItem}
        onClearCart={() => setCart([])}
        onNotify={onNotify}
      />
    </div>
  );
}
