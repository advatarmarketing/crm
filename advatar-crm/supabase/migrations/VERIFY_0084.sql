-- VERIFY 0084 - run this after 0084_service_price.sql. Every line should say OK.

select '1. "Your service" is set up (0080)' as check,
       case when to_regclass('public.client_service') is not null then 'OK' else 'PROBLEM - run 0080 first' end as result
union all
select '2. the "show the price" switch exists',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'client_service' and column_name = 'show_price')
            then 'OK' else 'PROBLEM - run 0084 again' end
union all
select '3. the price starts hidden for every new client',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'client_service' and column_name = 'show_price'
                            and is_nullable = 'NO' and column_default = 'false')
            then 'OK' else 'PROBLEM - run 0084 again' end;
