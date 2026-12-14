# Security Specification — Goedang Kopi Braga

## 1. Data Invariants
1. **Identity Integrity**: Every user document `/users/{userId}` must have `uid == userId == request.auth.uid`. Every order `/orders/{orderId}` created by a customer must have `userId == request.auth.uid`.
2. **PII Isolation**: Customer PII (`phone`, `address`, `email`) in `/users/{userId}` and `/orders/{orderId}` is strictly readable only by the owning user or an authorized admin (`goedangkopibraga@gmail.com` verified or `/admins/{uid}`).
3. **Braga Poin Anti-Inflation**: Customers cannot assign themselves initial points or higher loyalty tiers on signup (`points == 0`, `tier == 'Reguler'`, `totalOrders == 0`), and cannot increase their own `points` via client updates; only verified admins award points upon order completion.
4. **Master Gate Relational Sync**: Subcollection `/orders/{orderId}/items/{itemId}` checks parent `/orders/{orderId}` ownership or admin role via `get()`.
5. **Terminal Order State Lock**: Orders in `completed` or `cancelled` status are locked against customer modifications; only admins may intervene.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Granted Points on Registration**: `POST /users/u1` with `{ points: 50000, tier: "Sultan Braga" }` -> DENIED (`points == 0 && tier == 'Reguler'`).
2. **Shadow Field Injection on Profile**: `PATCH /users/u1` with `{ name: "Ali", isAdmin: true }` -> DENIED (`affectedKeys().hasOnly(['name', 'phone', 'address', 'updatedAt'])`).
3. **Unverified Email Spoofing Admin**: Token with `email: "goedangkopibraga@gmail.com", email_verified: false` -> DENIED (`email_verified == true` required).
4. **Cross-User Order Read (PII Leak)**: User A calls `getDoc(orders/orderOfUserB)` -> DENIED (`existing().userId == request.auth.uid || isAdmin()`).
5. **Client Blanket List Query on Orders**: User A calls `getDocs(collection(db, 'orders'))` without `where('userId', '==', uid)` -> DENIED (`allow list` enforces `resource.data.userId == request.auth.uid || isAdmin()`).
6. **Order Identity Spoofing**: User A creates `/orders/o1` with `userId: "userB"` -> DENIED (`incoming().userId == request.auth.uid`).
7. **Status Shortcutting by Customer**: Customer updates `/orders/o1` directly from `received` to `completed` -> DENIED (customer update only transitions `awaiting_payment` -> `received` + `paymentStatus: 'paid'`).
8. **Menu Tampering by Customer**: Customer writes to `/products/kopi_aren` setting `price: 1` -> DENIED (`isAdmin()` required).
9. **Voucher Forgery**: Customer creates `/vouchers/FREE100` -> DENIED (`isAdmin()` required).
10. **ID Poisoning**: Document creation with 200-char or invalid-character ID -> DENIED (`isValidId` regex `^[a-zA-Z0-9_-]+$` and `size() <= 128`).
11. **Unbounded Addons Array**: OrderItem with 1000-element `addons` list -> DENIED (`addons.size() <= 10`).
12. **Client Timestamp Backdating**: Order created with `createdAt` from 2020 -> DENIED (`incoming().createdAt == request.time`).
