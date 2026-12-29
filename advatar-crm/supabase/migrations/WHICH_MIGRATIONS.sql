-- WHICH MIGRATIONS HAVE I RUN?
--
-- Paste this whole thing into the Supabase SQL editor and press run.
-- It only READS — it changes nothing, and it is safe to run as often
-- as you like.
--
-- One row per migration, newest last, each saying RUN or NOT RUN and
-- what it was for. Anything before 0030 is left out on purpose: the
-- CRM could not sign you in or show a client without those, so if the
-- app works at all they are in.
--
-- Each check looks for the one thing its migration adds — a table, a
-- view or a column — rather than for a record of having run it, since
-- this project has no migrations table. That means it reports what is
-- actually in your database, which is the thing you want to know.

select *
from (
  values
    (
      '0030', 'Email notifications',
      case when exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'profiles' and column_name = 'notify_email'
      ) then 'RUN' else 'NOT RUN' end
    ),
    (
      '0031', 'Real names on messages, not "Someone"',
      case when to_regclass('public.team_directory') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0032', 'Notes',
      case when to_regclass('public.notes') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0033', 'The enquiry form on the website',
      case when to_regclass('public.enquiry_throttle') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0034', 'Blank content plan template with prompts',
      case when to_regclass('public.planners_backup_0034') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0035', 'Note subfolders, colours and bold/italic',
      case when exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'note_folders' and column_name = 'parent_id'
      ) then 'RUN' else 'NOT RUN' end
    ),
    (
      '0036', 'The Schedule tab',
      case when to_regclass('public.planner_blocks') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0037', 'Priority on to-dos',
      case when exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'tasks' and column_name = 'priority'
      ) then 'RUN' else 'NOT RUN' end
    ),
    (
      '0038', 'Connect a notes folder to a client',
      case when exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'note_folders' and column_name = 'client_id'
      ) then 'RUN' else 'NOT RUN' end
    ),
    (
      '0039', 'Passwords: client social media logins',
      case when to_regclass('public.client_credentials') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0040', 'Share a notes folder with its client',
      case when exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'note_folders' and column_name = 'shared_with_client'
      ) then 'RUN' else 'NOT RUN' end
    ),
    (
      '0041', 'Client packages and posting days',
      case when to_regclass('public.client_packages') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0042', 'Video schedule, client approvals, thumbnails and graphics',
      case when to_regclass('public.content_videos') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0043', 'Client Account page, live pop-ups, videographer privacy',
      case when to_regclass('public.client_accounts') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0044', 'Team access: the CEO chooses what each staff member sees',
      case when to_regclass('public.team_access') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0045', 'Video months: numbered videos in Month 1, Month 2...',
      case when to_regclass('public.content_cycles') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0046', 'Post links, engagement numbers and performance reports',
      case when to_regclass('public.video_posts') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0047', 'Which videographers may send videos straight to the client',
      case when to_regclass('public.videographer_access') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0048', 'Client side: Files sections, Content Hub results, guarantee switch, welcome tour',
      case when to_regclass('public.social_snapshots') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0049', 'Video post numbers fill in automatically from connected accounts',
      case when exists (select 1 from pg_constraint where conname = 'video_posts_metrics_source_check' and pg_get_constraintdef(oid) like '%platform%') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0050', 'Accounts we manage: profile links and first posting date',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'clients' and column_name = 'posting_started_on') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0051', 'Instagram numbers from a profile link (via Advatar''s own Instagram)',
      case when to_regclass('public.agency_instagram') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0052', 'Social stats scraper: readings, starting points, AI spend',
      case when to_regclass('public.social_readings') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0053', 'Client dashboard: video steps as to-dos, scripts, YOU',
      case when to_regclass('public.scripts') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0054', 'Guidelines: Filming / Editing, and a guide per content pillar',
      case when to_regclass('public.pillar_guides') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0055', 'Your Journey: paths, levels, progress and sign-off',
      case when to_regclass('public.journey_paths') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0056', 'Professional Replier on the Messages page',
      case when to_regclass('public.replier_runs') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0057', 'Proposals: client proposal links, packages, tracking and payment',
      case when to_regclass('public.proposals') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0058', 'Videographers add the video link on their clients'' videos',
      case when to_regprocedure('public.add_video_link(uuid, text, text)') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0059', 'Every other day as a way of posting',
      case when exists (select 1 from pg_constraint where conname = 'client_packages_posting_mode_check' and pg_get_constraintdef(oid) like '%alternate%') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0060', 'The client only sees a video once the CEO or operations approve it',
      case when exists (select 1 from pg_trigger where tgname = 'submissions_approve_before_client') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0061', 'Videographers tick posted, add post links and correct a wrong link',
      case when to_regprocedure('public.fix_video_link(uuid, text)') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0062', 'The video sales letter page (/enquire)',
      case when to_regclass('public.site_pages') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0063', 'Choosing the day a video was posted (for videographers)',
      case when to_regprocedure('public.set_video_posted_on(uuid, date)') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0064', 'Sending performance reports to the client',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'performance_reports' and column_name = 'sent_at') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0065', 'Upload notifications open the video; feedback to the videographer',
      case when exists (select 1 from pg_policies where tablename = 'submission_feedback' and policyname = 'submission_feedback: videographer answers the team') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0066', 'A thumbnail on each video',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'content_videos' and column_name = 'thumbnail_path') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0067', 'Replies that respect what each client pays for (notes for replies, in-app chat)',
      case when to_regclass('public.client_reply_notes') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0068', 'A caption on each video (with AI suggestions)',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'content_videos' and column_name = 'caption') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0069', 'Videos already posted show on the client''s Videos page',
      case when to_regclass('public.content_videos') is null or to_regclass('public.submissions') is null then 'NOT RUN'
           when (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.content_videos v join public.submissions s on s.id = v.submission_id where v.posted_at is not null and s.current_version >= 1 and s.visibility is distinct from ''team_and_client''', false, true, '')))[1]::text = '0' then 'RUN (or nothing to do)' else 'NOT RUN' end
    ),
    (
      '0070', 'The Professional Replier for operations managers',
      case when coalesce(pg_get_functiondef(to_regprocedure('public.can_use_replier()')), '') like '%operations_manager%' then 'RUN' else 'NOT RUN' end
    ),
    (
      '0071', 'Choose how often each client''s social numbers refresh',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'clients' and column_name = 'social_refresh_days') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0072', 'The Professional Replier writes new messages from scratch',
      case when exists (select 1 from pg_constraint where conname = 'replier_runs_mode_check') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0073', 'Daily tasks (To-do > Daily tasks and Daily data)',
      case when to_regclass('public.daily_checks') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0074', 'To-dos open what they''re about (the Replier''s message), pin to-dos to your dashboard',
      case when to_regclass('public.task_pins') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0075', 'Website & CRM Builder: template gallery and briefs',
      case when to_regclass('public.build_projects') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0076', 'Website & CRM Builder: building, previews, publishing and Setup',
      case when to_regclass('public.build_jobs') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0077', 'Leads from client websites and CRMs (client page → Leads)',
      case when to_regclass('public.client_leads') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0078', 'Builder manual mode: build with Claude Code, link existing sites, portal buttons',
      case when to_regclass('public.build_changes') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0079', 'Website visitor numbers (client page → Website), CRM stages and batch leads',
      case when to_regclass('public.site_daily') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0080', '"Your service" for every client: what we deliver, no prices (client page → Package)',
      case when to_regclass('public.client_service') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0081', 'Add, move and remove things on each client''s calendar (client page → Calendar)',
      case when to_regclass('public.client_calendar_hidden') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0082', 'Google search, the SEO score and site health (client page → Search & SEO)',
      case when to_regclass('public.seo_audits') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0083', 'Clicking a video in the client''s portal opens it; posted videos can always be watched',
      case when exists (select 1 from pg_trigger where tgname = 'content_videos_share_posted' and not tgisinternal) then 'RUN' else 'NOT RUN' end
    ),
    (
      '0084', '"Your service" looks like the proposal and can show the client their price (client page → Package)',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_service' and column_name = 'show_price') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0085', 'Builder: website + CRM in one app (e.g. an online school), and business numbers from client apps',
      case when to_regclass('public.site_metrics') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0086', 'Drag to-dos up and down to put them in your own order',
      case when to_regprocedure('public.reorder_tasks(uuid[])') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0087', 'Urgency, due date and client on the to-dos inside notes',
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'note_checklist_items' and column_name = 'due_date') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0088', 'The System: 12 stages with checklists on every client, and "My steps today"',
      case when to_regprocedure('public.system_finish(uuid)') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0089', 'The message library: what to say at each step, filled in for the client (System → Messages)',
      case when to_regclass('public.client_messages') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0090', 'Sales: call mode, proposals drafted from the call, your approval before a link goes out, follow-ups',
      case when to_regclass('public.call_reviews') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0091', 'Sales training: the 14 days, practice calls, the 10-point score and the scoreboard',
      case when to_regclass('public.practice_runs') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0092', 'Notifications on people''s phones, reminders, and who answers new enquiries',
      case when to_regclass('public.push_devices') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0093', 'What we need page, kick-off call, shoot and editor packs, second look, live moments',
      case when to_regclass('public.live_moments') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0094', 'The videographer guide: styles, recordings, quality check, load points, handover cards',
      case when to_regclass('public.recordings') is not null and to_regclass('public.styles') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0095', 'Happy clients: scores, rescue plans, month-end reports, monthly meetings, reviews, referrals, stories',
      case when to_regclass('public.client_rescues') is not null and to_regclass('public.month_packs') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0096', 'Extra services: calling a client''s leads, their offer and script, weekly sales updates, what we''re owed',
      case when to_regclass('public.client_offers') is not null and to_regclass('public.client_lead_owed') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0097', 'The Business: the CEO''s page, decisions, hours on work, hiring and the quarter plan',
      case when to_regclass('public.business_words') is not null and to_regclass('public.decisions') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0098', 'Talk to the CRM: the CEO says what changed, checks the list and confirms, with undo for 24 hours',
      case when to_regclass('public.voice_runs') is not null then 'RUN' else 'NOT RUN' end
    ),
    (
      '0099', 'Locks: tightens who can change what in the database',
      case when to_regprocedure('public.profiles_guard()') is not null and not has_table_privilege('authenticated', 'public.team_directory', 'update') then 'RUN' else 'NOT RUN - do this one first' end
    ),
    (
      '0100', 'One alert, not two, when a client asks for changes',
      case when exists (select 1 from pg_proc where proname = 'notify_feedback' and prosrc like '%client_decided_at = now()%') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0101', 'Last opened: only when they open the app themselves, never when you look at their CRM',
      case when exists (select 1 from pg_proc where proname = 'app_opened' and prosrc like '%5 minutes%') then 'RUN' else 'NOT RUN' end
    ),
    (
      '0102', 'You choose which guide videos your team sees',
      case when to_regclass('public.guide_video_choices') is not null then 'RUN' else 'NOT RUN' end
    )
) as t(migration, what_it_adds, status)
order by migration;
