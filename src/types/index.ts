// ─── AUTH & PROFILE ──────────────────────────────────────────

// Perfil básico del usuario admin (tabla: profiles)
export interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  created_at: string;
  updated_at: string;
}

// Perfil completo de cliente (tabla: customer_profiles)
export interface CustomerProfile {
  id: string;
  user_id: string;
  dni: string | null;
  full_name: string | null;
  phone: string;
  phone_verified: boolean;
  /** Cuenta creada desde el panel: debe completar su perfil al entrar */
  profile_pending?: boolean;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  notes: string | null;
  avatar_url: string | null;
  dni_photo_url: string | null;
  face_photo_url: string | null;
  verification_photo_url: string | null;
  kyc_status: 'pending' | 'approved' | 'rejected' | 'none';
  notification_preferences: {
    email: boolean;
    sms: boolean;
    internal: boolean;
  };
  created_at: string;
  updated_at: string;
}

// ─── PRODUCTS ────────────────────────────────────────────────

export interface Product {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  price_usd: number;
  price_bs_usd?: number | null;
  cost_usd: number | null;
  price_wholesale_eur: number | null;
  price_retail_eur: number | null;
  stock: number;
  minimum_stock: number | null;
  category: string | null;
  image_url: string | null;
  sizes: string[] | null;
  /** Contenido neto o medidas ("30 ml", "20 × 15 cm"), según la categoría */
  presentation?: string | null;
  /** Tallas, tonos o presentaciones con stock propio (stock del producto = su suma) */
  product_variants?: ProductVariant[];
  sold_count: number;
  created_at: string;
  updated_at: string;
}

export interface PublicProduct {
  id: string;
  name: string;
  description: string | null;
  price_usd: number;
  stock: number;
  category: string | null;
  image_url: string | null;
  sizes: string[] | null;
  /** Contenido neto o medidas ("30 ml", "20 × 15 cm"), según la categoría */
  presentation?: string | null;
  /** Tallas, tonos o presentaciones con stock propio (stock del producto = su suma) */
  product_variants?: ProductVariant[];
  sold_count: number;
  created_at: string;
}

/** Talla, tono o presentación de un producto, con sus unidades y (opcional) su precio */
export interface ProductVariant {
  id: string;
  label: string;
  stock: number;
  /** null = usa el precio del producto */
  price_usd: number | null;
  sort_order: number;
}

// ─── SALES & ORDERS ──────────────────────────────────────────

export type SaleStatus = 'pending' | 'confirmed' | 'cancelled';

export interface Sale {
  id: string;
  user_id: string;
  product_id: string | null;
  product_name: string;
  /** Talla, tono o presentación vendida */
  variant_id?: string | null;
  variant_label?: string | null;
  quantity: number;
  unit_price_usd: number;
  total_usd: number;
  total_bs: number | null;
  payment_method: string;
  client_name: string | null;
  client_dni: string | null;
  client_email: string | null;
  client_phone: string | null;
  client_address: string | null;
  is_credit: boolean;
  sale_modality: string | null;
  amount_paid: number | null;
  payment_status: string | null;
  sale_group_id: string | null;
  /** Cuenta de la clienta (la venta y lo que debe aparecen en su ficha de Clientes) */
  customer_user_id?: string | null;
  notes: string | null;
  status: SaleStatus;
  created_at: string;
  // Devoluciones (FASE 1 backend). Se pueblan vía select('*'); opcionales para
  // no romper los sitios que construyen ventas nuevas.
  returned_quantity?: number | null;
  returned_at?: string | null;
}

export type SaleInput = Omit<Sale, 'id' | 'user_id' | 'created_at' | 'status'> & { status?: SaleStatus };

// Respuesta del RPC `process_sale_return` (única autoridad de devoluciones).
export interface SaleReturnResult {
  success: boolean;
  idempotent: boolean;
  return_id: string;
  total_usd: number;
  refund_due_usd: number;
  refund_supported?: boolean;
}

// Tipo de devolución aceptado por el RPC.
export type SaleReturnType = 'anulacion' | 'devolucion_total' | 'devolucion_parcial';

export interface OrderItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total: number;
  image_url?: string;
}

export interface Order {
  id: string;
  user_id: string;
  customer_user_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  total_usd: number;
  delivery_fee?: number | null;
  total_bs: number | null;
  status: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  payment_method: string | null;
  banco_origen: string | null;
  numero_referencia: string | null;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded';
  shipping_address: string | null;
  shipping_city: string | null;
  shipping_state: string | null;
  tracking_number: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  /** Solo en ventas registradas en el panel (se muestran junto a los pedidos de la clienta) */
  source?: 'order' | 'sale';
  sale_group_id?: string | null;
  sale_ids?: string[];
  is_credit?: boolean;
  amount_paid?: number;
}

export interface CheckoutItem {
  id: string;
  name: string;
  quantity: number;
  price_usd: number;
}

export interface CheckoutData {
  payment_method: string;
  client_name: string;
  client_phone: string;
  notes?: string;
  total_bs_rate?: number;
  banco_origen?: string;
  numero_referencia?: string;
}

export interface CheckoutResponse {
  success: boolean;
  sale_ids: string[];
  total_usd: number;
  exchange_rate_used: number;
}

export interface StockValidationError {
  productId: string;
  productName: string;
  requested: number;
  available: number;
}

// ─── CREDITS & FINANCIAL ─────────────────────────────────────

export interface Credit {
  id: string;
  user_id: string;
  client_user_id: string | null;
  client_name: string;
  client_phone: string | null;
  client_email: string | null;
  credit_limit: number;
  current_balance: number;
  cut_off_day: number;
  grace_days: number;
  status: string;
  is_blocked: boolean;
  blocked_at: string | null;
  blocked_reason: string | null;
  next_due_date: string | null;
  last_payment_date: string | null;
  last_reminder_sent_at: string | null;
  reminders_sent: unknown; // Using unknown for Json compatible with older types if needed, or we can use generic Json
  notes: string | null;
  created_at: string;
  updated_at: string;
  trust_score: number | null;
  trust_level: 'CONFIABLE' | 'RIESGO' | 'CRITICO' | null;
  avg_payment_days: number | null;
  total_purchases: number | null;
  total_paid_on_time: number | null;
  total_paid_late: number | null;
  last_late_date: string | null;
  consecutive_late_payments: number | null;
  restriction_level: number | null;
  early_payment_discount: number | null;
  auto_limit_adjustment: boolean | null;
  calculatedStatus?: string;
  daysUntilDue?: number;
  daysOverdue?: number;
}

export interface CreditInput {
  client_name: string;
  client_phone?: string | null;
  client_email?: string | null;
  client_user_id?: string | null;
  credit_limit?: number;
  cut_off_day?: number;
  grace_days?: number;
  notes?: string | null;
  next_due_date?: string | null;
  early_payment_discount?: number;
  auto_limit_adjustment?: boolean;
}

export interface CreditTransaction {
  id: string;
  credit_id: string;
  user_id: string;
  type: 'CARGO' | 'ABONO';
  amount: number;
  previous_balance: number;
  new_balance: number;
  sale_id: string | null;
  description: string | null;
  created_at: string;
}

export interface CreditReminder {
  id: string;
  credit_id: string;
  reminder_type: string;
  channel: string;
  message: string;
  sent_at: string | null;
  delivered: boolean;
  created_at: string;
}

export interface PaymentPromise {
  id: string;
  credit_id: string;
  user_id: string;
  promised_amount: number;
  promised_date: string;
  actual_payment_date: string | null;
  actual_amount_paid: number | null;
  status: 'PENDIENTE' | 'CUMPLIDA' | 'INCUMPLIDA' | 'PARCIAL';
  client_accepted: boolean;
  accepted_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ─── PROVIDERS & PURCHASES ───────────────────────────────────

export interface Provider {
  id: string;
  user_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
}

export interface Purchase {
  id: string;
  user_id: string;
  provider_id: string | null;
  provider_name: string;
  amount_usd: number;
  amount_bs: number | null;
  status: string;
  notes: string | null;
  purchase_date: string;
  created_at: string;
  paid_at: string | null;
}

// ─── LEDGER (FINANCIAL INTEGRITY) ────────────────────────────

export interface LedgerEntry {
  id: string;
  user_id: string;
  entry_type: 'debit' | 'credit';
  amount_usd: number;
  amount_bs: number | null;
  reference_type: string;
  reference_id: string | null;
  description: string | null;
  balance_after_usd: number;
  balance_after_bs: number | null;
  metadata: Record<string, unknown>;
  is_reversal: boolean;
  reversal_of_id: string | null;
  reversed_by_id: string | null;
  created_at: string;
}

export interface LedgerEntryInput {
  entry_type: 'debit' | 'credit';
  amount_usd: number;
  amount_bs?: number | null;
  reference_type: string;
  reference_id?: string | null;
  description?: string | null;
  metadata?: Record<string, unknown>;
}

// ─── BUSINESS RULES ─────────────────────────────────────────

export type RuleType = 'credit_block' | 'limit_adjustment' | 'notification' | 'restriction';

export interface RuleConditions {
  min_trust_score?: number;
  max_trust_score?: number;
  max_overdue_days?: number;
  min_overdue_days?: number;
  min_balance?: number;
  max_balance?: number;
  credit_status?: string[];
}

export interface RuleActions {
  block_credit?: boolean;
  reduce_limit_percentage?: number;
  send_notification?: boolean;
  notification_channel?: string[];
  restriction_level?: number;
  custom_message?: string;
}

export interface BusinessRule {
  id: string;
  user_id: string;
  rule_key: string;
  rule_name: string;
  description: string | null;
  rule_type: RuleType;
  conditions: RuleConditions;
  actions: RuleActions;
  is_active: boolean | null;
  priority: number | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessRuleInput {
  rule_key: string;
  rule_name: string;
  description?: string;
  rule_type: RuleType;
  conditions: RuleConditions;
  actions: RuleActions;
  is_active?: boolean;
  priority?: number;
}

export interface ProductSummary {
  product_id: string;
  product_name: string;
  category: string | null;
  vendido: number;
  ventas: number;
  por_cobrar: number;
  pedidos: number;
  total_usd: number;
  total_bs: number;
  cobrado: number;
  pendiente: number;
}

export interface SalePayment {
  id: string;
  sale_id: string | null;
  sale_group_id: string | null;
  amount_usd: number;
  amount_bs: number | null;
  exchange_rate: number | null;
  usdt_rate: number | null;
  usdt_bought: number | null;
  payment_method: string;
  created_at: string;
  notes: string | null;
  status?: string;
}

export interface ProductDebtor {
  sale_id: string;
  sale_group_id: string;
  client_name: string;
  client_phone: string | null;
  created_at: string;
  quantity: number;
  total_usd: number;
  amount_paid: number;
  pending_usd: number;
  sale_modality: string | null;
}
