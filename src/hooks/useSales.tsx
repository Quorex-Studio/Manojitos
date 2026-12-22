/**
 * useSales — Core hook to manage sales processing and checkout.
 * Handles: CRUD, transactional checkouts, stock management on confirmation.
 * Tables: `sales`, `products`
 * RPCs: `process_checkout`
 * Returns: { sales, loading, addSale, confirmSale, cancelSale, processCheckout, deleteSale, refetch }
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { toast } from '@/hooks/use-toast';
import { saleSchema, validateInput } from '@/lib/validations';
import type {
  Sale,
  SaleStatus,
  SaleInput,
  StockValidationError,
  SalePayment,
  SaleReturnResult,
  SaleReturnType
} from '@/types';


export function useSales() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: sales = [], isLoading, refetch } = useQuery({
    queryKey: ['admin-sales'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []).map(sale => ({
        ...sale,
        status: sale.status as SaleStatus
      })) as Sale[];
    },
    enabled: !!user,
    staleTime: 1000 * 60 * 2,
    gcTime: 1000 * 60 * 10,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchOnMount: 'always',
  });

  const invalidateSales = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-sales'] });
  };

  // Crea venta en estado pending (transaccional)
  const addSale = async (sale: Omit<Sale, 'id' | 'user_id' | 'created_at' | 'status'>, status: SaleStatus = 'pending') => {
    if (!user) return { error: new Error('No autenticado') };

    try {
      const validated = validateInput<SaleInput>(saleSchema, { ...sale, status });

      const saleRow = {
          product_id: validated.product_id,
          product_name: validated.product_name,
          quantity: validated.quantity,
          unit_price_usd: validated.unit_price_usd,
          total_usd: validated.total_usd,
          total_bs: validated.total_bs,
          payment_method: validated.payment_method,
          client_name: validated.client_name,
          client_dni: validated.client_dni,
          client_email: validated.client_email,
          client_phone: validated.client_phone,
          client_address: validated.client_address,
          is_credit: validated.is_credit,
          sale_modality: validated.sale_modality,
          // Persistir el grupo que envía el POS (antes se perdía en la validación,
          // dejando ventas con sale_group_id NULL que no podían recibir abonos).
          // Si no viene, la BD asigna un grupo por defecto.
          sale_group_id: validated.sale_group_id ?? undefined,
          variant_id: validated.variant_id ?? null,
          variant_label: validated.variant_label ?? null,
          ...(validated.customer_user_id ? { customer_user_id: validated.customer_user_id } : {}),
          amount_paid: validated.amount_paid,
          payment_status: validated.payment_status,
          notes: validated.notes,
          status: validated.status,
          user_id: user.id
        };

      let { data, error } = await supabase
        .from('sales')
        .insert([saleRow])
        .select()
        .single();

      // A deleted customer account can leave an orphaned customer profile.
      // Keep the sale traceable by name/DNI instead of blocking the sale on
      // the invalid customer_user_id foreign key.
      if (error?.code === '23503' && validated.customer_user_id) {
        const { customer_user_id: _orphanedCustomer, ...saleWithoutCustomer } = saleRow;
        ({ data, error } = await supabase
          .from('sales')
          .insert([saleWithoutCustomer])
          .select()
          .single());
      }

      if (error) {
        toast({ title: 'Error', description: error.message || 'No se pudo registrar la venta', variant: 'destructive' });
      }
      return { data, error };
    } catch (validationError) {
      const errorMessage = validationError instanceof Error ? validationError.message : 'Datos inválidos';
      toast({ title: 'Error de validación', description: errorMessage, variant: 'destructive' });
      return { error: new Error(errorMessage) };
    }
  };

  // Confirmar venta - operación atómica via RPC (stock + ledger en una sola transacción)
  const confirmSale = async (saleId: string) => {
    if (!user) return { error: new Error('No autenticado') };

    const { data, error } = await supabase.rpc('confirm_pos_sale', {
      p_sale_id: saleId,
    });

    if (error) {
      toast({ title: 'Error', description: error.message || 'No se pudo confirmar la venta', variant: 'destructive' });
      return { error };
    }

    return { data, error: null };
  };

  // Cancelar venta pendiente
  const cancelSale = async (saleId: string) => {
    if (!user) return { error: new Error('No autenticado') };

    const { data: sale, error: fetchError } = await supabase
      .from('sales')
      .select('status')
      .eq('id', saleId)
      .single();

    if (fetchError || !sale) {
      return { error: fetchError || new Error('Venta no encontrada') };
    }

    if (sale.status === 'confirmed') {
      toast({ title: 'Error', description: 'No se puede cancelar una venta confirmada', variant: 'destructive' });
      return { error: new Error('No se puede cancelar una venta confirmada') };
    }

    const { error } = await supabase
      .from('sales')
      .update({ status: 'cancelled' })
      .eq('id', saleId);

    if (error) {
      toast({ title: 'Error', description: 'No se pudo cancelar la venta', variant: 'destructive' });
    } else {
      toast({ title: 'Venta cancelada', description: 'La venta ha sido cancelada' });
    }
    return { error };
  };

  // Tipos para el checkout transaccional
  interface CheckoutItem {
    id: string;
    name: string;
    quantity: number;
    price_usd: number;
    /** Talla, tono o presentación elegida (si el producto las tiene) */
    variant_id?: string | null;
  }

  interface CheckoutData {
    payment_method: string;
    client_name: string;
    client_phone: string;
    notes?: string;
    total_bs_rate?: number;
    banco_origen?: string;
    numero_referencia?: string;
    delivery_fee?: number;
  }

  interface CheckoutResponse {
    success: boolean;
    order_id?: string;
    sale_ids: string[];
    total_usd: number;
    exchange_rate_used: number;
  }

  // Validar stock antes de checkout
  const validateStock = async (items: CheckoutItem[]): Promise<{ valid: boolean; errors: StockValidationError[] }> => {
    const errors: StockValidationError[] = [];

    for (const item of items) {
      // Con variante se valida el stock de esa talla/tono/presentación, no el total
      const { data: product, error } = item.variant_id
        ? await supabase.from('product_variants').select('stock').eq('id', item.variant_id).single()
        : await supabase.from('products').select('stock').eq('id', item.id).single();

      if (error || !product) {
        errors.push({
          productId: item.id,
          productName: item.name,
          requested: item.quantity,
          available: 0,
        });
      } else if (product.stock < item.quantity) {
        errors.push({
          productId: item.id,
          productName: item.name,
          requested: item.quantity,
          available: product.stock,
        });
      }
    }

    return { valid: errors.length === 0, errors };
  };

  // Checkout transaccional - usa la función atómica del servidor
  // Nota: process_checkout usa un tipo compuesto (order_item_input[]) que Supabase
  // no expone en los tipos autogenerados del cliente. El cast es necesario.
  const processCheckout = async (
    items: CheckoutItem[],
    checkoutData: CheckoutData
  ) => {
    if (!user) return { error: new Error('No autenticado'), saleIds: [] as string[] };

    try {
      // Validar stock antes de procesar
      const { valid, errors } = await validateStock(items);

      if (!valid) {
        const errorMessages = errors.map(
          e => `${e.productName}: solicitaste ${e.requested}, pero solo quedan ${e.available}`
        );
        const errorMessage = `Stock insuficiente:\n${errorMessages.join('\n')}`;

        toast({
          title: 'Stock no disponible',
          description: errorMessage,
          variant: 'destructive',
        });

        return {
          error: new Error(errorMessage),
          saleIds: [],
          stockErrors: errors,
        };
      }

      const { data, error } = await (supabase.rpc as unknown as (
        fn: 'process_checkout',
        args: {
          items: CheckoutItem[];
          payment_method: string;
          client_name: string;
          client_phone: string;
          notes: string | null;
          total_bs_rate: number | null;
          p_banco_origen: string | null;
          p_numero_referencia: string | null;
          p_delivery_fee: number;
        }
      ) => Promise<{ data: CheckoutResponse | null; error: Error | null }>)(
        'process_checkout',
        {
          items,
          payment_method: checkoutData.payment_method,
          client_name: checkoutData.client_name,
          client_phone: checkoutData.client_phone,
          notes: checkoutData.notes || null,
          total_bs_rate: checkoutData.total_bs_rate || null,
          p_banco_origen: checkoutData.banco_origen || null,
          p_numero_referencia: checkoutData.numero_referencia || null,
          p_delivery_fee: checkoutData.delivery_fee || 0,
        }
      );

      if (error) {
        console.error('Error processing checkout:', error);
        throw error;
      }

      if (data?.success) {
        toast({ title: 'Éxito', description: 'Pedido procesado correctamente' });
        invalidateSales();

        // Correos (Resend): recibo a la clienta y aviso a la administración. No bloquean la compra.
        const orderId = data.order_id || data.sale_ids?.[0];
        supabase.functions.invoke('send-email', {
          body: {
            action: 'checkout',
            email: user.email,
            data: {
              order_id: orderId,
              client_name: checkoutData.client_name,
              payment_method: checkoutData.payment_method,
              total_usd: data.total_usd,
              items: items.map(i => ({ name: i.name, quantity: i.quantity, price_usd: i.price_usd })),
            }
          }
        }).catch(fnError => console.error('Error enviando recibo de compra:', fnError));
        // El aviso a la administración sale solo: trigger en orders → notificación → correo (email_outbox)

        return { error: null, saleIds: data.sale_ids as string[], orderId: orderId as string | undefined };
      } else {
        throw new Error('La transacción no se pudo completar');
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Error desconocido procesando la compra');
      toast({
        title: 'Error',
        description: error.message || 'No se pudo procesar el pedido. Verifica el stock.',
        variant: 'destructive',
      });
      return { error, saleIds: [] as string[] };
    }
  };

  const deleteSale = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('sales')
        .delete()
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      invalidateSales();
      toast({ title: 'Éxito', description: 'Venta eliminada' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message || 'No se pudo eliminar la venta', variant: 'destructive' });
    },
  });

  const updateSale = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<Sale> }) => {
      if (updates.total_usd !== undefined) {
        const { data, error } = await supabase.rpc('edit_sale_total', {
          p_sale_id: id,
          p_new_total_usd: updates.total_usd,
          p_notes: updates.notes || ''
        });
        if (error) throw error;
        // Also update total_bs if provided
        if (updates.total_bs !== undefined) {
           await supabase.from('sales').update({ total_bs: updates.total_bs }).eq('id', id);
        }
        return data;
      } else {
        const { data, error } = await supabase
          .from('sales')
          .update(updates)
          .eq('id', id)
          .select()
          .single();
  
        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => {
      invalidateSales();
      toast({ title: 'Éxito', description: 'Venta actualizada correctamente' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message || 'No se pudo actualizar la venta', variant: 'destructive' });
    },
  });

  const registerSalePayment = useMutation({
    mutationFn: async ({ 
      saleGroupId, amountUsd, amountBs, exchangeRate, usdtRate, usdtBought, paymentMethod, notes 
    }: { 
      saleGroupId: string; 
      amountUsd: number; 
      amountBs?: number;
      exchangeRate?: number;
      usdtRate?: number;
      usdtBought?: number;
      paymentMethod: string;
      notes?: string;
    }) => {
      // Find the group just for basic validation
      const sale = sales.find(s => s.sale_group_id === saleGroupId || s.id === saleGroupId);
      if (!sale) throw new Error('Venta o grupo no encontrado');

      const { data, error } = await supabase.rpc('process_group_abono', {
        p_sale_group_id: saleGroupId,
        p_amount_usd: amountUsd,
        p_amount_bs: amountBs || 0,
        p_exchange_rate: exchangeRate || 0,
        p_usdt_rate: usdtRate || 0,
        p_usdt_bought: usdtBought || 0,
        p_payment_method: paymentMethod,
        p_notes: notes || ''
      });

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      invalidateSales();
      toast({ title: 'Éxito', description: 'Abono registrado correctamente' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message || 'No se pudo registrar el abono', variant: 'destructive' });
    },
  });

  const updateSalePayment = useMutation({
    mutationFn: async ({ id, updates }: { id: string, updates: Partial<SalePayment> }) => {
      const { data, error } = await supabase.rpc('edit_group_abono', {
        p_abono_id: id,
        p_amount_usd: updates.amount_usd || 0,
        p_amount_bs: updates.amount_bs || 0,
        p_exchange_rate: updates.exchange_rate || 0,
        p_payment_method: updates.payment_method || 'efectivo_usd',
        p_notes: updates.notes || ''
      });
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      invalidateSales();
      toast({ title: 'Éxito', description: 'Abono actualizado correctamente' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message || 'No se pudo actualizar el abono', variant: 'destructive' });
    }
  });

  const voidSalePayment = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('void_group_abono', {
        p_abono_id: id
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      invalidateSales();
      toast({ title: 'Éxito', description: 'Abono anulado correctamente' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message || 'No se pudo anular el abono', variant: 'destructive' });
    }
  });

  // Devolución / anulación de una venta o grupo. La ÚNICA autoridad es el RPC
  // transaccional `process_sale_return`: la UI no toca stock, ventas, pagos ni
  // sale_returns directamente. El RPC valida admin (auth.uid + is_admin),
  // recalcula el grupo y es idempotente por `p_idempotency_key`.
  // Nota: los tipos autogenerados del cliente aún no exponen este RPC (igual que
  // `process_checkout`), por eso el cast puntual.
  const processSaleReturn = useMutation({
    mutationFn: async ({
      saleGroupId,
      items,
      returnType,
      reason,
      idempotencyKey,
    }: {
      saleGroupId: string;
      items: { sale_id: string; quantity: number }[];
      returnType: SaleReturnType;
      reason?: string | null;
      idempotencyKey: string;
    }): Promise<SaleReturnResult> => {
      if (!user) throw new Error('No autenticado');

      const { data, error } = await (supabase.rpc as unknown as (
        fn: 'process_sale_return',
        args: {
          p_sale_group_id: string;
          p_items: { sale_id: string; quantity: number }[];
          p_return_type: SaleReturnType;
          p_reason: string | null;
          p_idempotency_key: string;
        }
      ) => Promise<{ data: SaleReturnResult | null; error: Error | null }>)(
        'process_sale_return',
        {
          p_sale_group_id: saleGroupId,
          p_items: items,
          p_return_type: returnType,
          p_reason: reason ?? null,
          p_idempotency_key: idempotencyKey,
        }
      );

      if (error) throw error;
      if (!data) throw new Error('La devolución no devolvió un resultado válido');
      return data;
    },
    onSuccess: () => {
      // Refrescar ventas y productos (el stock cambió dentro del RPC).
      invalidateSales();
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
    },
    // El componente muestra el resultado/errores con detalle (refund_due_usd, etc.).
  });

  // Las mutaciones ya invalidan el caché automáticamente vía invalidateSales().
  // StoreSync también escucha cambios de otras sesiones.

  return {
    sales,
    loading: isLoading,
    addSale,
    confirmSale,
    cancelSale,
    processCheckout,
    validateStock,
    deleteSale: deleteSale.mutateAsync,
    updateSale: updateSale.mutateAsync,
    registerSalePayment: registerSalePayment.mutateAsync,
    updateSalePayment: updateSalePayment.mutateAsync,
    voidSalePayment: voidSalePayment.mutateAsync,
    processSaleReturn: processSaleReturn.mutateAsync,
    refetch,
  };
}
