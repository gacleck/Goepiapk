export const RELATIONAL_SQL_SCHEMA = `-- Skema Database Relasional Goedang Kopi Braga (PostgreSQL)
-- Outlet: Jl. Braga No. 17, Bandung

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid VARCHAR(128) UNIQUE NOT NULL,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) UNIQUE NOT NULL,
  phone VARCHAR(25),
  address TEXT,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  tier VARCHAR(30) NOT NULL DEFAULT 'Reguler',
  total_orders INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  id VARCHAR(128) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(50) NOT NULL,
  description TEXT,
  price INTEGER NOT NULL CHECK (price > 0),
  image_url TEXT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
  is_customizable BOOLEAN NOT NULL DEFAULT TRUE,
  prep_minutes INTEGER NOT NULL DEFAULT 10,
  sales_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_options (
  id VARCHAR(128) PRIMARY KEY,
  option_group VARCHAR(20) NOT NULL CHECK (option_group IN ('size', 'temperature', 'sugar', 'ice', 'addon')),
  label VARCHAR(60) NOT NULL,
  extra_price INTEGER NOT NULL DEFAULT 0,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vouchers (
  id VARCHAR(128) PRIMARY KEY,
  code VARCHAR(30) UNIQUE NOT NULL,
  title VARCHAR(100) NOT NULL,
  discount_type VARCHAR(15) NOT NULL CHECK (discount_type IN ('fixed', 'percent')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  min_purchase INTEGER NOT NULL DEFAULT 0,
  max_discount INTEGER NOT NULL DEFAULT 0,
  valid_until DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  usage_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE orders (
  id VARCHAR(128) PRIMARY KEY,
  order_number VARCHAR(30) UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_method VARCHAR(20) NOT NULL CHECK (order_method IN ('pickup', 'delivery', 'dine_in')),
  table_number VARCHAR(20),
  delivery_address TEXT,
  delivery_fee INTEGER NOT NULL DEFAULT 0,
  delivery_provider VARCHAR(20),
  delivery_distance_km NUMERIC(5, 2) NOT NULL DEFAULT 0,
  delivery_duration_text VARCHAR(40),
  customer_lat DOUBLE PRECISION,
  customer_lng DOUBLE PRECISION,
  driver_lat DOUBLE PRECISION,
  driver_lng DOUBLE PRECISION,
  driver_name VARCHAR(80),
  driver_phone VARCHAR(25),
  driver_plate VARCHAR(24),
  delivery_tracking_status VARCHAR(30),
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  voucher_code VARCHAR(30),
  voucher_discount INTEGER NOT NULL DEFAULT 0,
  points_used INTEGER NOT NULL DEFAULT 0,
  points_discount INTEGER NOT NULL DEFAULT 0,
  points_earned INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  payment_method VARCHAR(30) NOT NULL,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  payment_reference VARCHAR(64),
  payment_code VARCHAR(160),
  payment_expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  status VARCHAR(30) NOT NULL DEFAULT 'awaiting_payment',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_items (
  id VARCHAR(128) PRIMARY KEY,
  order_id VARCHAR(128) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id VARCHAR(128) NOT NULL REFERENCES products(id),
  product_name VARCHAR(100) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  base_price INTEGER NOT NULL,
  unit_price INTEGER NOT NULL,
  total_price INTEGER NOT NULL,
  size VARCHAR(30),
  temperature VARCHAR(20),
  sugar_level VARCHAR(30),
  ice_level VARCHAR(30),
  addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes VARCHAR(200)
);

CREATE TABLE loyalty_logs (
  id VARCHAR(128) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id VARCHAR(128) REFERENCES orders(id) ON DELETE SET NULL,
  log_type VARCHAR(20) NOT NULL CHECK (log_type IN ('earn', 'redeem', 'bonus')),
  points_delta INTEGER NOT NULL,
  description VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_devices (
  id VARCHAR(128) PRIMARY KEY,
  channel_key VARCHAR(30) NOT NULL CHECK (channel_key IN ('IDC', 'Virtual Account', 'GrabPay', 'GoPay', 'OVO', 'DANA')),
  device_name VARCHAR(80) NOT NULL,
  terminal_id VARCHAR(40) NOT NULL,
  merchant_id VARCHAR(40) NOT NULL,
  connection_type VARCHAR(30) NOT NULL,
  port_label VARCHAR(80),
  status VARCHAR(20) NOT NULL DEFAULT 'connected',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_reconcile BOOLEAN NOT NULL DEFAULT TRUE,
  last_latency_ms INTEGER NOT NULL DEFAULT 0,
  last_ping_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE printer_devices (
  id VARCHAR(128) PRIMARY KEY,
  printer_role VARCHAR(20) NOT NULL CHECK (printer_role IN ('cashier', 'kitchen')),
  printer_name VARCHAR(80) NOT NULL,
  connection_type VARCHAR(30) NOT NULL,
  interface_address VARCHAR(80),
  paper_width VARCHAR(10) NOT NULL DEFAULT '80mm',
  baud_rate INTEGER NOT NULL DEFAULT 9600,
  copies INTEGER NOT NULL DEFAULT 1,
  auto_print_on_paid BOOLEAN NOT NULL DEFAULT TRUE,
  auto_cut BOOLEAN NOT NULL DEFAULT TRUE,
  open_cash_drawer BOOLEAN NOT NULL DEFAULT FALSE,
  print_logo_header BOOLEAN NOT NULL DEFAULT TRUE,
  footer_note VARCHAR(160),
  status VARCHAR(20) NOT NULL DEFAULT 'connected',
  last_test_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_orders_user_created ON orders(user_id, created_at DESC);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_loyalty_logs_user ON loyalty_logs(user_id, created_at DESC);`;

export const MOBILE_CLIENT_BLUEPRINT = `// Arsitektur Lintas Platform (Flutter / React Native -> Real-Time Cloud)
1. Splash & Brand Identity:
   - Assets: logo_goedang_kopi_braga.png (#FAF6F2 canvas, #4A2E1B espresso, #9E5329 caramel)
   - Fixed Outlet Banner: "Goedang Kopi Braga — Jl. Braga No. 17, Bandung"

2. Auth & Profil Pelanggan:
   - Firebase Auth + Verifikasi WhatsApp OTP + Alamat Pengiriman Area Bandung

3. State & Real-Time Sync:
   - Stream / Listener pada koleksi: products, product_options, vouchers, settings
   - Live Order Stream: orders/{orderId} (status: awaiting_payment -> received -> preparing -> ready -> completed)
   - Push & Sound Alert pada Admin Kitchen Display saat order baru berstatus 'received'

4. Loyalty Engine ("Braga Poin"):
   - Reguler (0 - 149 pts) -> Penikmat Braga (150 - 499 pts) -> Sultan Braga (500+ pts)
   - Perolehan poin dinamis berdasarkan konfigurasi kasir (default: 10 poin / Rp 10.000)`;
