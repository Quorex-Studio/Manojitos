create function public.admin_correct_invoice(p_group uuid,p_action text,p_lines uuid[],p_total numeric,p_paid numeric,p_name text,p_profile uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c public.customer_profiles%rowtype;
 ids uuid[];
 items jsonb;
 old_users uuid[];
 result jsonb;
begin
 if auth.uid() is null or public.is_admin() is not true then raise exception 'Solo administradores'; end if;
 perform 1 from public.sales where sale_group_id=p_group order by id for update;
 if not found then raise exception 'Factura sin grupo válido'; end if;
 select array_agg(id order by id),array_agg(distinct customer_user_id),
 jsonb_agg(jsonb_build_object('sale_id',id,'quantity',quantity-returned_quantity)) filter(where quantity>returned_quantity)
 into ids,old_users,items from public.sales where sale_group_id=p_group
 having bool_and(status='confirmed' and coalesce(client_name,'')=p_name)
 and round(sum(total_usd),2)=round(p_total,2) and round(sum(coalesce(amount_paid,0)),2)=round(p_paid,2);
 if items is null or ids is distinct from array(select unnest(p_lines) order by 1) or p_name is null then
 raise exception 'La factura cambió o ya fue devuelta. Actualiza la lista.'; end if;
 if p_action='cancel' then
 if exists(select from public.sales s left join public.products p on p.id=s.product_id where s.sale_group_id=p_group and s.quantity>s.returned_quantity and p.id is null) then raise exception 'Falta un producto en el inventario. Revisa la factura antes de anular.'; end if;
 result:=public.process_sale_return(p_group,items,'anulacion','Anulación desde cuentas por cobrar','cancel-invoice-'||p_group);
 update public.sales set status='cancelled' where sale_group_id=p_group;
 return result;
 elsif p_action='assign' then
 select cp.* into c from public.customer_profiles cp join auth.users u on u.id=cp.user_id where cp.id=p_profile and u.deleted_at is null and nullif(btrim(cp.full_name),'') is not null;
 if not found then raise exception 'El perfil no tiene una cuenta activa vinculada. Revisa Clientes.'; end if;
 update public.sales set customer_user_id=c.user_id,client_name=c.full_name,client_phone=c.phone,client_dni=c.dni,client_email=c.email,client_address=c.address where sale_group_id=p_group;
 perform public.log_audit_event(auth.uid(),'SALE_CUSTOMER_CHANGED','sale_group',p_group,jsonb_build_object('previous',old_users,'current',c.user_id),null,null);
 return jsonb_build_object('success',true);
 end if;
 raise exception 'Acción desconocida';
end $$;
revoke all on function public.admin_correct_invoice(uuid,text,uuid[],numeric,numeric,text,uuid) from public,anon;
grant execute on function public.admin_correct_invoice(uuid,text,uuid[],numeric,numeric,text,uuid) to authenticated;