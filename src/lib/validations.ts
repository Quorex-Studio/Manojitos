import { z } from 'zod';
import type { SaleStatus } from '@/types';
import { normalizeImageUrl } from '@/lib/imageUrl';

// Sanitize text to prevent XSS - removes potential HTML tags
export const sanitizeText = (text: string): string => {
  return text
    .trim()
    .replace(/[<>]/g, '')
    .slice(0, 2000);
};

// Product validation schema
export const productSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido').max(200, 'Máximo 200 caracteres').transform(sanitizeText),
  price_usd: z.number().nonnegative('El precio no puede ser negativo').max(1000000, 'Precio máximo excedido'),
  price_bs_usd: z.number().nonnegative('El precio en Bs no puede ser negativo').max(1000000).optional().nullable(),
  cost_usd: z.number().nonnegative('El costo no puede ser negativo').max(1000000).default(0),
  price_wholesale_eur: z.number().nonnegative('El precio mayorista no puede ser negativo').max(1000000).default(0),
  price_retail_eur: z.number().nonnegative('El precio detal no puede ser negativo').max(1000000).default(0),
  stock: z.number().int('El stock debe ser entero').nonnegative('El stock no puede ser negativo'),
  description: z.string().max(2000, 'Máximo 2000 caracteres').optional().nullable().transform(val => val ? sanitizeText(val) : val),
  category: z.string().max(100, 'Máximo 100 caracteres').optional().nullable().transform(val => val ? sanitizeText(val) : val),
  // Enlaces de Drive/Dropbox se guardan ya convertidos a la imagen directa
  image_url: z.string().url('La URL de la imagen no es válida').max(2000, 'La URL de la imagen es demasiado larga').optional().nullable().transform(val => normalizeImageUrl(val)),
  // Tallas o tonos que elige la clienta (según la categoría)
  sizes: z.array(z.string().trim().min(1).max(30)).max(30).optional().nullable(),
  presentation: z.string().trim().max(60, 'Máximo 60 caracteres').optional().nullable().transform(val => val ? sanitizeText(val) : null),
});

export type ProductInput = z.infer<typeof productSchema>;

// Debt validation schema
export const debtSchema = z.object({
  client_name: z.string().min(1, 'El nombre del cliente es requerido').max(200).transform(sanitizeText),
  client_dni: z.string().max(20).optional().nullable().or(z.literal('')).transform(val => val ? sanitizeText(val) : val),
  client_email: z.string().email('Email inválido').max(255).optional().nullable().or(z.literal('')),
  client_phone: z.string().regex(/^\+58(?:412|414|422|424|416|426|2\d{2})\d{7}$/, 'Formato inválido. Ej: +584121234567').optional().nullable().or(z.literal('')).transform(val => val ? sanitizeText(val) : val),
  client_address: z.string().max(200).optional().nullable().transform(val => val ? sanitizeText(val) : val),
  amount_usd: z.number().positive('El monto debe ser mayor a 0').max(1000000),
  amount_bs: z.number().nonnegative().max(100000000).optional().nullable(),
  status: z.enum(['pending', 'paid']).default('pending'),
  notes: z.string().max(1000).optional().nullable().transform(val => val ? sanitizeText(val) : val),
  sale_id: z.string().uuid().optional().nullable(),
});

export type DebtInput = z.infer<typeof debtSchema>;

// Credit validation schema
export const creditSchema = z.object({
  client_name: z.string().min(1, 'El nombre del cliente es requerido').max(200).transform(sanitizeText),
  client_email: z.string().email('Email inválido').optional().nullable().or(z.literal('')),
  client_phone: z.string().regex(/^\+58(?:412|414|422|424|416|426|2\d{2})\d{7}$/, 'Formato inválido. Ej: +584121234567').optional().nullable().or(z.literal('')).transform(val => val ? sanitizeText(val) : val),
  client_user_id: z.string().uuid().optional().nullable(),
  credit_limit: z.number().nonnegative('El límite no puede ser negativo').max(1000000),
  current_balance: z.number().nonnegative().default(0),
  cut_off_day: z.number().int().min(1).max(31).default(15),
  grace_days: z.number().int().min(0).max(30).default(3),
  notes: z.string().max(2000).optional().nullable().transform(val => val ? sanitizeText(val) : val),
});

// We keep this as the internal validation type, but index.ts CreditInput is the canonical one for API/Props
export type CreditValidationInput = z.infer<typeof creditSchema>;

// Payment promise validation schema
export const paymentPromiseSchema = z.object({
  credit_id: z.string().uuid('ID de crédito inválido'),
  promised_amount: z.number().positive('El monto debe ser mayor a 0').max(1000000),
  promised_date: z.string().refine(date => {
    const promisedDate = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return promisedDate >= today;
  }, 'La fecha debe ser hoy o en el futuro'),
  notes: z.string().max(1000).optional().nullable().transform(val => val ? sanitizeText(val) : val),
});

export type PaymentPromiseInput = z.infer<typeof paymentPromiseSchema>;

// Sale status enum
export const SALE_STATUSES = ['pending', 'confirmed', 'cancelled'] as const;

// Sale validation schema
export const saleSchema = z.object({
  product_id: z.string().uuid().optional().nullable(),
  product_name: z.string().min(1).max(200).transform(sanitizeText),
  quantity: z.number().int().positive('La cantidad debe ser mayor a 0'),
  unit_price_usd: z.number().nonnegative('El precio no puede ser negativo'),
  total_usd: z.number().nonnegative(),
  total_bs: z.number().nonnegative().optional().nullable(),
  payment_method: z.string().min(1).max(50),
  client_name: z.string().max(200).optional().nullable().transform(val => val ? sanitizeText(val) : val),
  client_dni: z.string().max(20).optional().nullable().or(z.literal('')).transform(val => val ? sanitizeText(val) : val),
  client_email: z.string().email('Email inválido').max(255).optional().nullable().or(z.literal('')),
  client_phone: z.string().regex(/^\+58(?:412|414|422|424|416|426|2\d{2})\d{7}$/, 'Formato inválido. Ej: +584121234567').optional().nullable().or(z.literal('')).transform(val => val ? sanitizeText(val) : val),
  client_address: z.string().max(200).optional().nullable().transform(val => val ? sanitizeText(val) : val),
  is_credit: z.boolean().default(false),
  sale_modality: z.string().optional().nullable().default('contado'),
  // Agrupa las líneas de una misma venta. Debe persistirse para que la cuenta
  // pueda recibir abonos por la ruta de grupo; si se omite, la BD asigna uno.
  sale_group_id: z.string().uuid().optional().nullable(),
  // Talla, tono o presentación vendida (descuenta su propio stock)
  variant_id: z.string().uuid().optional().nullable(),
  variant_label: z.string().max(40).optional().nullable(),
  // Cuenta de la clienta: así la venta (y lo que debe) aparece en su ficha de Clientes
  customer_user_id: z.string().uuid().optional().nullable(),
  amount_paid: z.number().nonnegative().default(0),
  payment_status: z.enum(['pending', 'partial', 'paid']).default('paid'),
  notes: z.string().max(1000).optional().nullable().transform(val => val ? sanitizeText(val) : val),
  status: z.enum(SALE_STATUSES).default('pending'),
});

export type SaleInput = z.infer<typeof saleSchema>;

// Provider validation schema
export const providerSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido').max(200).transform(sanitizeText),
  phone: z.string().regex(/^\+58(?:412|414|422|424|416|426|2\d{2})\d{7}$/, 'Formato inválido. Ej: +584121234567').optional().nullable().or(z.literal('')).transform(val => val ? sanitizeText(val) : val),
  email: z.string().email('Email inválido').max(255).optional().nullable().or(z.literal('')),
  notes: z.string().max(2000).optional().nullable().transform(val => val ? sanitizeText(val) : val),
});

export type ProviderInput = z.infer<typeof providerSchema>;

// Purchase validation schema
export const purchaseSchema = z.object({
  provider_id: z.string().uuid().optional().nullable(),
  provider_name: z.string().min(1).max(200).transform(sanitizeText),
  amount_usd: z.number().positive('El monto debe ser mayor a 0').max(1000000),
  amount_bs: z.number().nonnegative().max(100000000).optional().nullable(),
  purchase_date: z.string(),
  status: z.enum(['pending', 'paid']).default('pending'),
  notes: z.string().max(1000).optional().nullable().transform(val => val ? sanitizeText(val) : val),
});

export type PurchaseInput = z.infer<typeof purchaseSchema>;

// Validate and return parsed data or throw with user-friendly error
export function validateInput<T>(schema: z.ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const firstError = result.error.errors[0];
    throw new Error(firstError?.message || 'Datos inválidos');
  }
  return result.data;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre', price_usd: 'Precio (USD)', price_bs_usd: 'Precio en bolívares', stock: 'Stock',
  image_url: 'Imagen', description: 'Descripción', category: 'Categoría', presentation: 'Contenido o medidas',
};

/** Valida y, si falla, lanza un error legible ("Imagen: La URL … es demasiado larga") en vez del JSON de Zod. */
export function validateFriendly<T>(schema: z.ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const e = result.error.errors[0];
    const field = FIELD_LABELS[String(e?.path?.[0] ?? '')];
    throw new Error(field ? `${field}: ${e.message}` : e?.message || 'Datos inválidos');
  }
  return result.data;
}

