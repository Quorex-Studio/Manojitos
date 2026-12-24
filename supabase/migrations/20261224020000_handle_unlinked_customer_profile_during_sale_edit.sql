create or replace function public.guard_missing_customer_login() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if tg_table_name='sales' then target:=new.customer_user_id; else target:=new.client_user_id; end if;
 if target is null or public.is_admin() is not true or exists(select from auth.users where id=target) then return new; end if;
 if tg_table_name='sales' and tg_op='UPDATE' then
   if old.customer_user_id is not null then
     raise exception 'La cuenta elegida ya no existe. Se conserva el vínculo anterior. Selecciona otra cuenta.';
   end if;
   if exists(select from public.customer_profiles where user_id=target) then
     new.customer_user_id:=null;
   end if;
 elsif exists(select from public.customer_profiles p where p.user_id=target and length(public.normalize_ve_phone(new.client_phone))>=10 and public.normalize_ve_phone(p.phone)=public.normalize_ve_phone(new.client_phone)) then
   if tg_table_name='sales' then new.customer_user_id:=null; else new.client_user_id:=null; end if;
 end if;
 return new;
end $$;