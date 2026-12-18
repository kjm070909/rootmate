import { parseCourse, parseStart } from './course'
import { supabase } from './supabase'

const UNIQUE_VIOLATION = '23505'

// 사용자에게 그대로 보여줄 수 있는 오류
export class AccountError extends Error {}

// 서버가 로그인 토큰을 받아주지 않는다는 뜻이다(서명 키 교체, 만료 등).
// 이 토큰은 모든 요청에 실리므로 그대로 두면 공개 게시판까지 불러오지 못한다
const INVALID_SESSION_CODES = new Set(['PGRST301', 'PGRST303'])
let sessionExpired = false
let endingSession = null

function isInvalidSession(error) {
  return INVALID_SESSION_CODES.has(error?.code) || /\bjwt\b/i.test(error?.message ?? '')
}

// 이 브라우저의 로그인 정보만 지운다. 동시에 여러 요청이 실패해도 한 번만 로그아웃한다
function endInvalidSession() {
  endingSession ??= (async () => {
    const { data } = await supabase.auth.getSession()

    // 로그인하지 않은 상태라면 토큰 때문이 아니므로 그대로 둔다
    if (data.session) {
      sessionExpired = true
      await supabase.auth.signOut({ scope: 'local' })
    }
  })()
    .catch(() => {})
    .finally(() => {
      endingSession = null
    })

  return endingSession
}

// 토큰 문제로 로그아웃됐는지 한 번만 알려준다
export function takeSessionExpired() {
  const expired = sessionExpired
  sessionExpired = false
  return expired
}

async function checkSession({ error }) {
  if (isInvalidSession(error)) {
    await endInvalidSession()
  }
}

async function unwrap(response) {
  await checkSession(response)

  if (response.error) {
    throw response.error
  }

  return response.data
}

export async function fetchNickname(userId) {
  const profile = await unwrap(
    await supabase.from('profiles').select('nickname').eq('id', userId).maybeSingle(),
  )

  return profile?.nickname ?? null
}

export async function saveNickname(userId, nickname, exists) {
  const profiles = supabase.from('profiles')
  const response = exists
    ? await profiles.update({ nickname }).eq('id', userId)
    : await profiles.insert({ nickname })
  const { error } = response

  await checkSession(response)

  if (error?.code === UNIQUE_VIOLATION) {
    throw new AccountError('이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.')
  }

  if (error) {
    throw error
  }
}

export async function deleteAccount() {
  await unwrap(await supabase.rpc('delete_account'))
}

function requestBoardCourses({ keyword, limit }, signal) {
  // 다음 목록이 있는지 알 수 있도록 하나 더 요청한다
  const request = supabase
    .from('courses')
    .select('id,title,course,created_at,profiles(nickname)')
    .order('created_at', { ascending: false })
    .order('id')
    .limit(limit + 1)
    .abortSignal(signal)
  // 검색 패턴으로 해석되는 문자는 뺀다
  const term = keyword.replace(/[*%_\\"]/g, ' ').trim()

  return term ? request.filter('search_text', 'ilike', `%${term}%`) : request
}

export async function fetchBoardCourses({ keyword, limit }, signal) {
  let response = await requestBoardCourses({ keyword, limit }, signal)

  // 게시판은 로그인 없이도 볼 수 있으므로 토큰 문제로 실패하면 로그아웃한 뒤 한 번 더 요청한다
  if (isInvalidSession(response.error)) {
    await endInvalidSession()
    response = await requestBoardCourses({ keyword, limit }, signal)
  }

  const rows = await unwrap(response)

  // 다른 사용자가 올린 외부 입력이므로 형태가 맞는 코스만 보여준다
  const courses = rows.slice(0, limit).flatMap((row) => {
    const course = parseCourse(row.course)

    return course
      ? [
          {
            ...course,
            id: row.id,
            title: row.title,
            nickname: row.profiles?.nickname ?? '',
            createdAt: row.created_at,
          },
        ]
      : []
  })

  return { courses, hasMore: rows.length > limit }
}

export async function fetchAccountCourses() {
  const rows = await unwrap(
    await supabase
      .from('saved_courses')
      .select('id,title,course,start,created_at,courses(id)')
      .order('created_at', { ascending: false }),
  )

  return rows
    .filter((row) => parseCourse(row.course))
    .map((row) => ({
      id: row.id,
      title: row.title,
      course: row.course,
      start: parseStart(row.start),
      savedAt: Date.parse(row.created_at),
      published: Boolean(row.courses),
    }))
}

// 응답을 놓쳐 다시 저장해도 같은 코스가 두 번 생기지 않게 한다
export async function addAccountCourses(courses) {
  await unwrap(
    await supabase.from('saved_courses').upsert(
      courses.map(({ id, title, course, start, savedAt }) => ({
        id,
        title,
        course,
        start,
        created_at: new Date(savedAt).toISOString(),
      })),
      { ignoreDuplicates: true },
    ),
  )
}

export async function deleteAccountCourse(id) {
  await unwrap(await supabase.from('saved_courses').delete().eq('id', id))
}

export async function publishCourse({ id, title, course }) {
  const response = await supabase.from('courses').insert({ id, title, course })
  const { error } = response

  await checkSession(response)

  // 응답만 놓치고 실제로는 올라간 코스를 다시 올리면 같은 id로 충돌한다
  if (error && error.code !== UNIQUE_VIOLATION) {
    throw error
  }
}

export async function unpublishCourse({ id }) {
  await unwrap(await supabase.from('courses').delete().eq('id', id))
}
