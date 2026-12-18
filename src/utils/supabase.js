import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
// 브라우저에 공개되는 키. 접근 범위는 supabase/schema.sql의 권한으로 제한한다
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

const query = new URLSearchParams(window.location.search)
const hash = new URLSearchParams(window.location.hash.slice(1))

// 클라이언트가 주소를 정리하기 전에 카카오에서 돌아온 결과를 읽어둔다
export const loginReturn = {
  attempted: query.has('code') || query.has('error') || hash.has('error'),
  error: query.get('error') ?? hash.get('error'),
}

// 토큰이 주소의 해시에 실리지 않도록 PKCE 방식을 쓴다. 해시는 공유 링크가 사용한다
export const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } })
    : null

export function clearLoginParams() {
  const url = new URL(window.location.href)

  for (const name of ['code', 'error', 'error_code', 'error_description']) {
    url.searchParams.delete(name)
  }

  if (hash.has('error')) {
    url.hash = ''
  }

  window.history.replaceState(null, '', url)
}
