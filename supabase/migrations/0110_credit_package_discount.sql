-- Credit packages on offer (Admin → Credits & Commission → package → Discount).
-- price_inr stays what members are charged; list_price_inr is the regular price
-- they see struck through (null = no discount). discount_type records how the
-- admin typed it (a discount price, or a % off) so the form shows it the same way.

alter table public.credit_packages
  add column if not exists list_price_inr numeric(12, 2),
  add column if not exists discount_type text;

alter table public.credit_packages drop constraint if exists credit_packages_list_price_check;
alter table public.credit_packages
  add constraint credit_packages_list_price_check check (list_price_inr is null or list_price_inr >= 0);

alter table public.credit_packages drop constraint if exists credit_packages_discount_type_check;
alter table public.credit_packages
  add constraint credit_packages_discount_type_check check (discount_type is null or discount_type in ('price', 'pct'));
