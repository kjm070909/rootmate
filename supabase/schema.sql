-- 로그인, 내 코스, 코스 게시판에 쓰는 테이블.
-- Supabase 대시보드의 SQL Editor에 전체를 붙여넣고 한 번 실행한다.

-- 코스 형식: { "keepOrder": true, "places": [[이름, 위도, 경도], ...] }
create function public.is_valid_course(course jsonb, min_places int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(course -> 'places') = 'array'
      then jsonb_array_length(course -> 'places') between min_places and 100
        and octet_length(course::text) <= 40000
    else false
  end;
$$;

-- 닉네임. 게시판에 작성자로 공개된다
create table public.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nickname text not null check (
    nickname = btrim(nickname) and char_length(nickname) between 2 and 12
  )
);

create unique index profiles_nickname_idx on public.profiles (lower(nickname));

-- 내 코스. 본인만 볼 수 있다
create table public.saved_courses (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  course jsonb not null check (public.is_valid_course(course, 1)),
  -- 목록에 없는 출발지. 집처럼 사적인 곳일 수 있어 게시판에는 넣지 않는다
  start jsonb check (octet_length(start::text) <= 2000),
  created_at timestamptz not null default now()
);

create index saved_courses_owner_idx on public.saved_courses (owner_id, created_at desc);

-- 게시판. 내 코스의 사본을 공개하며, 내 코스를 지우면 함께 사라진다
create table public.courses (
  id uuid primary key references public.saved_courses (id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  course jsonb not null check (public.is_valid_course(course, 2)),
  created_at timestamptz not null default now(),
  search_text text generated always as (title || ' ' || (course::text)) stored
);

create index courses_created_at_idx on public.courses (created_at desc, id);

alter table public.profiles enable row level security;
alter table public.saved_courses enable row level security;
alter table public.courses enable row level security;

-- owner_id는 입력 권한을 주지 않아 항상 로그인한 사용자로 채워진다
revoke all on public.profiles, public.saved_courses, public.courses from anon, authenticated;
grant select on public.profiles, public.courses to anon, authenticated;
grant insert (nickname), update (nickname) on public.profiles to authenticated;
grant select, delete on public.saved_courses to authenticated;
grant insert (id, title, course, start, created_at) on public.saved_courses to authenticated;
grant insert (id, title, course), delete on public.courses to authenticated;

create policy "누구나 닉네임 보기" on public.profiles
  for select to anon, authenticated using (true);
create policy "본인 닉네임 만들기" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "본인 닉네임 바꾸기" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "본인 코스 보기" on public.saved_courses
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "본인 코스 저장" on public.saved_courses
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "본인 코스 삭제" on public.saved_courses
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "누구나 게시판 보기" on public.courses
  for select to anon, authenticated using (true);
-- saved_courses는 본인 것만 보이므로 남의 코스 id로는 올릴 수 없다
create policy "본인 코스 올리기" on public.courses
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.saved_courses as saved where saved.id = courses.id)
  );
create policy "본인 코스 내리기" on public.courses
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 회원 탈퇴. 위 내용을 이미 실행했다면 이 아래만 따로 실행하면 된다.
-- 로그인 사용자를 지우면 닉네임, 내 코스, 게시판 코스가 외래 키로 함께 삭제된다.
create function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
