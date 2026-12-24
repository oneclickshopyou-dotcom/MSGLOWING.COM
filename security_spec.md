# MS Glowing Security Specification

## 1. Data Invariants
- Public users can read active storefront products (`/products`) and public storefront settings (`/settings/storefront`), and perform single-document `get` on `/orderTracking/{orderNumber}` (zero PII).
- Wholesale costs (`/productCosts/{productId}`) are strictly isolated from `/products` and readable/writable only by verified admins.
- Public customer orders can only be created with `status: 'customer_order'`, `source: 'customer'`, `stockDeducted: false`, `codReceived: false`, `waybillId: ''`, `extraCharge: 0`, `totalCost: 0`, bounded strings, valid item list (`1..25`), and server timestamps.
- Unauthenticated users cannot `get`, `list`, `update`, or `delete` `/orders` or `/customers`.
- Only verified staff/admin accounts (verified email matching bootstrap admin `oneclickshopyou@gmail.com` or existing `/staffRoles/{emailKey}` doc) can list/manage orders, waybill ranges, couriers, customers, and counters.
- Only verified admins can manage `/products`, `/productCosts`, `/staffRoles`, `/settings/*`, `/activityLogs` reads, and delete orders.
- `/activityLogs` are append-only (`create` allowed for staff/admin; `update` and `delete` denied).

## 2. Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated order list scrape**: `list /orders` without auth.
2. **Unauthenticated customer PII read**: `get /customers/0771234567` without auth.
3. **Unauthenticated product cost read**: `get /productCosts/bag1` without auth.
4. **Public order tracking collection scrape**: `list /orderTracking` without auth.
5. **Fake customer order with pre-approved status**: `create /orders/o1` with `status: 'completed'`.
6. **Customer order with ghost field**: `create /orders/o2` with extra field `isAdmin: true`.
7. **Customer order with oversized string (>400 chars address)**: `create /orders/o3` with 2KB address.
8. **Customer order with spoofed timestamp**: `create /orders/o4` with client-provided past `createdAt`.
9. **Customer order with empty items list**: `create /orders/o5` with `items: []`.
10. **Staff attempting to escalate role**: `update /staffRoles/x` setting `role: 'admin'` by non-admin.
11. **Staff attempting to mutate immutable activity log**: `delete /activityLogs/l1` by staff.
12. **Unverified email claiming admin email**: `read /orders` with `email: 'oneclickshopyou@gmail.com'` and `email_verified: false`.
