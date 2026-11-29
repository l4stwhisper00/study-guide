create table if not exists public.site_analytics_events (
 id bigint generated always as identity primary key,
 visitor_id uuid not null,
 user_id uuid references auth.users(id) on delete set null,
 event_name text not null check(event_name in ('page_view','click','action')),
 page text not null check(char_length(page)<=120),
 label text not null default '' check(char_length(label)<=160),
 created_at timestamptz not null default now()
);
create index if not exists site_analytics_events_created_at_idx on public.site_analytics_events(created_at desc);
create index if not exists site_analytics_events_user_created_idx on public.site_analytics_events(user_id,created_at desc);
create index if not exists site_analytics_events_visitor_created_idx on public.site_analytics_events(visitor_id,created_at desc);
alter table public.site_analytics_events enable row level security;
revoke all on public.site_analytics_events from anon,authenticated;
grant insert on public.site_analytics_events to anon,authenticated;
grant usage,select on sequence public.site_analytics_events_id_seq to anon,authenticated;
drop policy if exists "Visitors record analytics events" on public.site_analytics_events;
create policy "Visitors record analytics events" on public.site_analytics_events for insert to anon,authenticated with check(true);
drop policy if exists "Admins read analytics events" on public.site_analytics_events;
create policy "Admins read analytics events" on public.site_analytics_events for select to authenticated using(exists(select 1 from public.site_admins a where a.user_id=(select auth.uid())));
create or replace function public.admin_dashboard_data() returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.site_admins where user_id=auth.uid()) then raise exception 'admin access required' using errcode='42501'; end if;
 select jsonb_build_object(
 'stats',jsonb_build_object(
 'all_views',(select count(*) from public.site_analytics_events where event_name='page_view'),
 'today_views',(select count(*) from public.site_analytics_events where event_name='page_view' and created_at>=date_trunc('day',now())),
 'week_views',(select count(*) from public.site_analytics_events where event_name='page_view' and created_at>=now()-interval '7 days'),
 'visitors',(select count(distinct visitor_id) from public.site_analytics_events),
 'users',(select count(*) from public.account_usernames)),
 'users',coalesce((select jsonb_agg(jsonb_build_object('user_id',u.user_id,'username',u.username,'display_name',coalesce(p.display_name,''),'created_at',u.created_at,'last_seen',x.last_seen,'events',coalesce(x.events,0)) order by x.last_seen desc nulls last)
 from public.account_usernames u left join public.study_profiles p on p.user_id=u.user_id
 left join lateral(select max(e.created_at) last_seen,count(*) events from public.site_analytics_events e where e.user_id=u.user_id)x on true),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'username',coalesce(u.username,'Гость'),'event_name',e.event_name,'page',e.page,'label',e.label,'created_at',e.created_at) order by e.created_at desc)
 from (select * from public.site_analytics_events order by created_at desc limit 120)e left join public.account_usernames u on u.user_id=e.user_id),'[]'::jsonb)
 ) into result;
 return result;
end; $$;
revoke all on function public.admin_dashboard_data() from public,anon;
grant execute on function public.admin_dashboard_data() to authenticated;