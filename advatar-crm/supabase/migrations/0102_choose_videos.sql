-- 0102: you choose which guide videos the team sees.
--
-- One line for each YouTube video in the videographer guide: keep it, or
-- remove it. A video nobody has chosen yet isn't shown. The same choice
-- counts everywhere the video is used: a style's main video, its videos to
-- learn from, and Your Journey.
--
-- The first run also takes off the videos already turned down: filming on a
-- phone, and three of the first main videos.
--
-- Safe to run more than once. Needs 0094.

do $$
declare first_time boolean := to_regclass('public.guide_video_choices') is null;
begin
  if to_regclass('public.styles') is null then raise exception 'Run database update 0094 first.'; end if;
  if first_time then
    create table public.guide_video_choices (
      youtube_id text primary key check (youtube_id ~ '^[A-Za-z0-9_-]{6,20}$'),
      choice text not null check (choice in ('keep', 'remove')),
      chosen_at timestamptz not null default now()
    );
    insert into public.guide_video_choices (youtube_id, choice)
    select distinct v.id, 'remove' from (
      select substring(example_url from '(?:v=|youtu\.be/|shorts/|embed/)([A-Za-z0-9_-]{6,20})') as id, coalesce(example_title, '') as title,
             stand_in and key in ('event-highlight', 'testimonial', 'brand-film') as off
        from public.styles
      union all select youtube_id, title, false from public.style_refs
      union all select w ->> 'youtube_id', coalesce(w ->> 'title', ''), false from public.journey_levels, jsonb_array_elements(watch) w
    ) v
    where v.id is not null and (v.off or v.title ~* '\m(dji|osmo|iphones?|smart ?phones?|phones?|android)\M');
  end if;
end $$;

alter table public.guide_video_choices enable row level security;
revoke all on public.guide_video_choices from anon, authenticated;
grant select, insert, update, delete on public.guide_video_choices to authenticated;

drop policy if exists "guide_video_choices: team reads" on public.guide_video_choices;
create policy "guide_video_choices: team reads" on public.guide_video_choices for select using (public.is_team());
drop policy if exists "guide_video_choices: management chooses" on public.guide_video_choices;
create policy "guide_video_choices: management chooses" on public.guide_video_choices for all using (public.is_management()) with check (public.is_management());
