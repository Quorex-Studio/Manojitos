/**
 * usePublicProducts — Hook to fetch public product catalog for customers.
 * Filters: Only products with stock > 0.
 * Tables: `products`
 * Cache: 5min stale, 30min garbage collection.
 * Returns: { products, loading, categories, refetch, getProductById }
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PublicProduct } from '@/types';
import { withDirectImage } from '@/lib/imageUrl';
import { useProductCategories } from './useProductCategories';

export type { PublicProduct };


// Hook para obtener productos públicos
export function usePublicProducts() {
  const { categories: configured } = useProductCategories();

  const { data: products = [], isLoading, refetch } = useQuery({
    queryKey: ['public-products'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, description, price_usd, stock, category, image_url, sizes, presentation, sold_count, created_at, product_variants(id, label, stock, price_usd, sort_order)')
        .gt('stock', 0) // Solo productos con stock
        .order('created_at', { ascending: false })
        .limit(1000); // todo el catálogo con stock (antes 100 escondía productos)

      if (error) throw error;
      return (data as PublicProduct[]).map(withDirectImage);
    },
    staleTime: 1000 * 60 * 5, // 5 minutos de caché (evita lecturas innecesarias)
    gcTime: 1000 * 60 * 30, // Mantener en memoria 30 min
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchOnMount: 'always',
  });

  // Categorías con productos disponibles, en el orden de Configuración → Categorías
  const order = new Map(configured.map((c, i) => [c.name, i]));
  const categories = [...new Set(
    products
      .map(p => p.category)
      .filter((c): c is string => c !== null && c.trim() !== '')
  )].sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999) || a.localeCompare(b));

  // Función helper para obtener un producto específico (usa caché si existe)
  const getProductById = async (id: string, fresh = false): Promise<PublicProduct | null> => {
    // Primero buscar en el caché de React Query
    const cachedProduct = products.find(p => p.id === id);
    if (!fresh && cachedProduct) return cachedProduct;

    // Si no está en caché (ej. navegación directa), buscar en DB
    const { data, error } = await supabase
      .from('products')
      .select('id, name, description, price_usd, stock, category, image_url, sizes, presentation, sold_count, created_at, product_variants(id, label, stock, price_usd, sort_order)')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return withDirectImage(data as PublicProduct);
  };

  return {
    products,
    loading: isLoading,
    categories,
    refetch,
    getProductById
  };
}
