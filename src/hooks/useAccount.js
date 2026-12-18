import { useEffect, useState } from 'react'
import { MAX_NICKNAME_LENGTH } from '../constants/course'
import {
  AccountError,
  deleteAccount,
  fetchNickname,
  saveNickname,
  takeSessionExpired,
} from '../utils/courseBoard'
import { clearLoginParams, loginReturn, supabase } from '../utils/supabase'

const LOGIN_ERROR = '카카오 로그인에 실패했습니다. 잠시 후 다시 시도해주세요.'

export function useAccount() {
  // undefined는 로그인 여부를 확인하는 중이라는 뜻이다
  const [session, setSession] = useState(supabase ? undefined : null)
  // 누구의 닉네임인지 함께 저장해 계정이 바뀌어도 이전 닉네임이 남지 않게 한다
  const [profile, setProfile] = useState({ userId: null, nickname: null, failed: false })
  const [profileAttempt, setProfileAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!supabase) {
      return
    }

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)

      // 서버가 로그인 토큰을 거부해 자동으로 로그아웃한 경우
      if (event === 'SIGNED_OUT' && takeSessionExpired()) {
        setMessage('로그인 정보가 만료되어 로그아웃했습니다. 다시 로그인해주세요.')
      }

      if (event === 'INITIAL_SESSION' && loginReturn.attempted) {
        clearLoginParams()
        document.getElementById('courses')?.scrollIntoView()

        if (!nextSession) {
          setMessage(
            loginReturn.error === 'access_denied' ? '카카오 로그인을 취소했습니다.' : LOGIN_ERROR,
          )
        }
      }
    })

    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) {
      return
    }

    let cancelled = false

    fetchNickname(userId)
      .then((nickname) => {
        if (!cancelled) {
          setProfile({ userId, nickname, failed: false })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProfile({ userId, nickname: null, failed: true })
        }
      })

    return () => {
      cancelled = true
    }
  }, [profileAttempt, userId])

  async function signIn() {
    setMessage('')

    const { origin, pathname } = window.location
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'kakao',
      options: {
        redirectTo: `${origin}${pathname}`,
        // Supabase 기본값은 이메일과 프로필 사진까지 요청한다. 쓰지 않는 정보이고,
        // 이메일은 권한이 없는 앱이면 카카오가 로그인을 거절하므로 닉네임만 요청한다
        queryParams: { scope: 'profile_nickname' },
      },
    })

    if (error) {
      setMessage(LOGIN_ERROR)
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    setMessage(error ? '로그아웃하지 못했습니다. 잠시 후 다시 시도해주세요.' : '로그아웃했습니다.')
  }

  async function withdraw() {
    setMessage('')

    try {
      await deleteAccount()
    } catch {
      setMessage('회원 탈퇴를 하지 못했습니다. 잠시 후 다시 시도해주세요.')
      return false
    }

    // 계정은 이미 지워졌으므로 로그아웃 요청이 실패해도 이 브라우저의 로그인 정보만 지우면 된다
    await supabase.auth.signOut({ scope: 'local' })
    setSession(null)
    setMessage('회원 탈퇴가 완료되었습니다. 그동안 이용해주셔서 감사합니다.')
    return true
  }

  async function changeNickname(nickname) {
    setMessage('')

    try {
      await saveNickname(userId, nickname, Boolean(profile.nickname))
      setProfile({ userId, nickname, failed: false })
      setMessage('닉네임을 저장했습니다.')
      return true
    } catch (error) {
      setMessage(
        error instanceof AccountError
          ? error.message
          : '닉네임을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.',
      )
      return false
    }
  }

  const profileLoaded = profile.userId === userId

  return {
    accountLoading: session === undefined || (Boolean(userId) && !profileLoaded),
    accountMessage: message,
    changeNickname,
    nickname: userId && profileLoaded ? profile.nickname : null,
    profileFailed: Boolean(userId) && profileLoaded && profile.failed,
    retryProfile: () => setProfileAttempt((prev) => prev + 1),
    signIn,
    signOut,
    suggestedNickname: String(session?.user.user_metadata?.name ?? '')
      .trim()
      .slice(0, MAX_NICKNAME_LENGTH)
      .trim(),
    userId,
    withdraw,
  }
}
