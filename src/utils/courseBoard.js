import { parseCourse, parseStart } from './course'
import { supabase } from './supabase'

const UNIQUE_VIOLATION = '23505'

// 사용자에게 그대로 보여줄 수 있는 오류
export class AccountError extends Error {}

function unwrap({ data, error }) {
  if (error) {
    throw error
  }

  return data
}

export async function fetchNickname(userId) {
  const profile = unwrap(
    await supabase.from('profiles').select('nickname').eq('id', userId).maybeSingle(),
  )

  return profile?.nickname ?? null
}

export async function saveNickname(userId, nickname, exists) {
  const profiles = supabase.from('profiles')
  const { error } = exists
    ? await profiles.update({ nickname }).eq('id', userId)
    : await profiles.insert({ nickname })

  if (error?.code === UNIQUE_VIOLATION) {
    throw new AccountError('이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.')
  }

  if (error) {
    throw error
  }
}

export async function deleteAccount() {
  unwrap(await supabase.rpc('delete_account'))
}

export async function fetchBoardCourses({ keyword, limit }, signal) {
  // 다음 목록이 있는지 알 수 있도록 하나 더 요청한다
  let request = supabase
    .from('courses')
    .select('id,title,course,created_at,profiles(nickname)')
    .order('created_at', { ascending: false })
    .order('id')
    .limit(limit + 1)
    .abortSignal(signal)
  // 검색 패턴으로 해석되는 문자는 뺀다
  const term = keyword.replace(/[*%_\\"]/g, ' ').trim()

  if (term) {
    request = request.filter('search_text', 'ilike', `%${term}%`)
  }

  const rows = unwrap(await request)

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
  const rows = unwrap(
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
  unwrap(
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
  unwrap(await supabase.from('saved_courses').delete().eq('id', id))
}

export async function publishCourse({ id, title, course }) {
  const { error } = await supabase.from('courses').insert({ id, title, course })

  // 응답만 놓치고 실제로는 올라간 코스를 다시 올리면 같은 id로 충돌한다
  if (error && error.code !== UNIQUE_VIOLATION) {
    throw error
  }
}

export async function unpublishCourse({ id }) {
  unwrap(await supabase.from('courses').delete().eq('id', id))
}
