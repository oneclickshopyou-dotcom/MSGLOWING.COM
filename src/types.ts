export type OrderStatus =
  | 'customer_order'
  | 'pending'
  | 'ready'
  | 'dispatched'
  | 'completed'
  | 'returned'
  | 'cancelled';

export type OrderSource = 'customer' | 'admin';

export type StaffRoleType = 'admin' | 'staff';

export interface ProductColorVariant {
  color: string;
  image: string;
  stock?: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  sku: string;
  material?: string;
  dimensions?: string;
  strapType?: string;
  colors?: string;
  colorVariants?: ProductColorVariant[];
  capacity?: string;
  price: number;
  offerPrice: number;
  stock: number;
  lowStockThreshold: number;
  images: string[];
  active: boolean;
  featured: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductCost {
  productId: string;
  cost: number;
  updatedAt?: unknown;
}

export interface OrderLineItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  waybillId: string;
  receiverName: string;
  receiverPhone: string;
  deliveryAddress: string;
  district: string;
  city: string;
  postalCode: string;
  notes: string;
  items: OrderLineItem[];
  description: string;
  totalQty: number;
  subtotal: number;
  courier: string;
  courierCharge: number;
  extraCharge: number;
  codAmount: number;
  totalCost: number;
  status: OrderStatus;
  source: OrderSource;
  stockDeducted: boolean;
  codReceived: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  readyAt?: unknown;
  dispatchedAt?: unknown;
  completedAt?: unknown;
  codReceivedAt?: unknown;
}

export interface OrderTracking {
  orderNumber: string;
  status: OrderStatus;
  itemSummary: string;
  totalQty: number;
  courier: string;
  waybillId: string;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  phone: string;
  name: string;
  address: string;
  district: string;
  city: string;
  postalCode: string;
  orderCount: number;
  updatedAt?: unknown;
}

export interface WaybillRange {
  id: string;
  label: string;
  startCode: string;
  endCode: string;
  createdAt?: unknown;
}

export interface Courier {
  id: string;
  name: string;
  phone: string;
  charge: number;
  createdAt?: unknown;
}

export interface StaffRole {
  id: string;
  email: string;
  fullName: string;
  role: StaffRoleType;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StorefrontSettings {
  shopName: string;
  whatsappNumber: string;
  facebookUrl: string;
  deliveryNote: string;
  defaultDeliveryFee: number;
  showColorsAsCards?: boolean;
  updatedAt?: unknown;
}

export interface OperationsSettings {
  orderPrefix: string;
  defaultCourier: string;
  defaultCourierCharge: number;
  defaultExtraCharge: number;
  confirmTemplate: string;
  dispatchTemplate: string;
  deliveredTemplate: string;
  smsEnabled?: boolean;
  smsProxyUrl?: string;
  smsSenderId?: string;
  smsConfirmTemplate?: string;
  smsReadyTemplate?: string;
  smsDispatchTemplate?: string;
  smsDeliveredTemplate?: string;
  updatedAt?: unknown;
}

export interface ActivityLog {
  id: string;
  actorEmail: string;
  actorUid: string;
  action: string;
  details: string;
  createdAt?: unknown;
}

export interface CartItem {
  productId: string;
  name: string;
  color?: string;
  price: number;
  image: string;
  qty: number;
  maxStock: number;
}

export const SRI_LANKA_DISTRICTS: string[] = [
  'Ampara',
  'Anuradhapura',
  'Badulla',
  'Batticaloa',
  'Colombo',
  'Galle',
  'Gampaha',
  'Hambantota',
  'Jaffna',
  'Kalutara',
  'Kandy',
  'Kegalle',
  'Kilinochchi',
  'Kurunegala',
  'Mannar',
  'Matale',
  'Matara',
  'Monaragala',
  'Mullaitivu',
  'Nuwara Eliya',
  'Polonnaruwa',
  'Puttalam',
  'Ratnapura',
  'Trincomalee',
  'Vavuniya',
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; colorClass: string; dotClass: string }
> = {
  customer_order: {
    label: 'New Order',
    colorClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    dotClass: 'bg-amber-500',
  },
  pending: {
    label: 'Pending',
    colorClass: 'bg-orange-50 text-orange-800 border border-orange-200',
    dotClass: 'bg-orange-500',
  },
  ready: {
    label: 'Ready',
    colorClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  dispatched: {
    label: 'Dispatched',
    colorClass: 'bg-sky-50 text-sky-800 border border-sky-200',
    dotClass: 'bg-sky-500',
  },
  completed: {
    label: 'Completed',
    colorClass: 'bg-neutral-100 text-neutral-800 border border-neutral-300',
    dotClass: 'bg-neutral-600',
  },
  returned: {
    label: 'Returned',
    colorClass: 'bg-rose-50 text-rose-800 border border-rose-200',
    dotClass: 'bg-rose-500',
  },
  cancelled: {
    label: 'Cancelled',
    colorClass: 'bg-neutral-50 text-neutral-500 border border-neutral-200',
    dotClass: 'bg-neutral-400',
  },
};

export const DEFAULT_STOREFRONT_SETTINGS: StorefrontSettings = {
  shopName: 'MS Glowing',
  whatsappNumber: '94741107917',
  facebookUrl: 'https://www.facebook.com/profile.php?id=100066614916408',
  deliveryNote: 'Island-wide delivery in 24–48 hours · Cash on Delivery',
  defaultDeliveryFee: 350,
  showColorsAsCards: true,
};

export const DEFAULT_OPERATIONS_SETTINGS: OperationsSettings = {
  orderPrefix: 'MS-',
  defaultCourier: 'PromptXpress',
  defaultCourierCharge: 350,
  defaultExtraCharge: 0,
  confirmTemplate:
    'Hi {name}, thank you for your order {order_number} ({description}). Total COD: Rs {cod}. We are preparing your parcel. - {shop}',
  dispatchTemplate:
    'Hi {name}, your order {order_number} has been dispatched via {courier}. Waybill: {waybill}. Total COD: Rs {cod}. - {shop}',
  deliveredTemplate:
    'Hi {name}, thank you for shopping with {shop}! Your order {order_number} has been delivered. Hope you love your bag!',
  smsEnabled: false,
  smsProxyUrl: '',
  smsSenderId: 'TextLKDemo',
  smsConfirmTemplate:
    '{shop}: Order {order_number} confirmed. COD Rs {cod}. We are preparing your parcel. Thank you!',
  smsReadyTemplate:
    '{shop}: Order {order_number} ready via {courier}. WB: {waybill}. COD Rs {cod}. Thank you!',
  smsDispatchTemplate:
    '{shop}: Order {order_number} dispatched via {courier}. WB: {waybill}. COD Rs {cod}.',
  smsDeliveredTemplate:
    '{shop}: Order {order_number} delivered. Thank you for shopping with us!',
};

export const BOOTSTRAP_ADMIN_EMAIL = 'oneclickshopyou@gmail.com';
