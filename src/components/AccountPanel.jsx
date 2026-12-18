import { useState } from 'react'
import { MAX_NICKNAME_LENGTH, MIN_NICKNAME_LENGTH } from '../constants/course'

function NicknameForm({ initialNickname, onCancel, onSubmit }) {
  const [nickname, setNickname] = useState(initialNickname)
  const [saving, setSaving] = useState(false)
  const trimmed = nickname.trim()

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    await onSubmit(trimmed)
    setSaving(false)
  }

  return (
    <form className="nickname-form" onSubmit={handleSubmit}>
      <label htmlFor="nickname">닉네임</label>
      <p className="muted">
        게시판에 올린 코스에 작성자로 공개됩니다. {MIN_NICKNAME_LENGTH}~{MAX_NICKNAME_LENGTH}자로
        정해주세요.
      </p>
      <div className="search-row">
        <input
          id="nickname"
          type="text"
          autoComplete="off"
          value={nickname}
          maxLength={MAX_NICKNAME_LENGTH}
          onChange={(event) => setNickname(event.target.value)}
        />
        <button
          type="submit"
          className="button-primary"
          disabled={saving || trimmed.length < MIN_NICKNAME_LENGTH}
        >
          {saving ? '저장 중' : '저장'}
        </button>
        {onCancel ? (
          <button type="button" className="button-text" onClick={onCancel}>
            취소
          </button>
        ) : null}
      </div>
    </form>
  )
}

function WithdrawSection({ onWithdraw }) {
  const [confirming, setConfirming] = useState(false)
  const [working, setWorking] = useState(false)

  async function handleWithdraw() {
    setWorking(true)

    // 성공하면 로그아웃 화면으로 바뀌며 이 구역이 사라진다
    if (!(await onWithdraw())) {
      setWorking(false)
    }
  }

  if (!confirming) {
    return (
      <button type="button" className="button-text withdraw-open" onClick={() => setConfirming(true)}>
        회원 탈퇴
      </button>
    )
  }

  return (
    <div className="withdraw-confirm">
      <strong>정말 탈퇴할까요?</strong>
      <p>
        닉네임, 계정에 저장한 코스, 게시판에 올린 코스가 모두 바로 삭제되며 되돌릴 수 없습니다.
        이 브라우저에만 저장한 코스와 지금 담아둔 장소는 남습니다.
      </p>
      <p className="muted">
        카카오 계정과 이 서비스의 연결은 카카오계정 설정의 &apos;연결된 서비스 관리&apos;에서 끊을 수
        있습니다.
      </p>
      <div className="course-actions">
        <button type="button" className="button-danger" disabled={working} onClick={handleWithdraw}>
          {working ? '탈퇴하는 중' : '탈퇴하기'}
        </button>
        <button
          type="button"
          className="button-outline"
          disabled={working}
          onClick={() => setConfirming(false)}
        >
          취소
        </button>
      </div>
    </div>
  )
}

function AccountBody({ account }) {
  const [editing, setEditing] = useState(false)
  const { accountLoading, nickname, profileFailed, userId } = account

  async function handleNickname(next) {
    if (await account.changeNickname(next)) {
      setEditing(false)
    }
  }

  const signOutButton = (
    <button type="button" className="button-text" onClick={account.signOut}>
      로그아웃
    </button>
  )

  if (accountLoading) {
    return <p className="muted">로그인 상태를 확인하고 있습니다.</p>
  }

  if (!userId) {
    return (
      <div className="account-row">
        <p>로그인하면 내 코스를 다른 기기에서도 보고, 게시판에 올릴 수 있습니다.</p>
        <button type="button" className="kakao-login" onClick={account.signIn}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 3C6.500 3 2 6.500 2 10.800c0 2.800 1.900 5.200 4.700 6.600l-1 3.600c-.1.3.3.6.6.4l4.300-2.800 1.400.1c5.500 0 10-3.500 10-7.900S17.500 3 12 3Z"
            />
          </svg>
          카카오 로그인
        </button>
      </div>
    )
  }

  if (profileFailed) {
    return (
      <div className="account-row">
        <p className="is-error">닉네임을 불러오지 못했습니다.</p>
        <div className="course-actions">
          <button type="button" className="button-outline" onClick={account.retryProfile}>
            다시 불러오기
          </button>
          {signOutButton}
        </div>
      </div>
    )
  }

  if (!nickname || editing) {
    return (
      <>
        <NicknameForm
          key={userId}
          initialNickname={nickname ?? account.suggestedNickname}
          onCancel={nickname ? () => setEditing(false) : null}
          onSubmit={handleNickname}
        />
        {nickname ? null : signOutButton}
      </>
    )
  }

  return (
    <div className="account-row">
      <p>
        <strong>{nickname}</strong>님으로 로그인했습니다.
      </p>
      <div className="course-actions">
        <button type="button" className="button-outline" onClick={() => setEditing(true)}>
          닉네임 변경
        </button>
        {signOutButton}
      </div>
    </div>
  )
}

function AccountPanel({ account }) {
  const signedIn = Boolean(account.userId) && !account.accountLoading

  return (
    <section className="account-panel" aria-label="계정">
      <AccountBody account={account} />
      {signedIn ? <WithdrawSection key={account.userId} onWithdraw={account.withdraw} /> : null}
      <p className="share-message" role="status">
        {account.accountMessage}
      </p>
    </section>
  )
}

export default AccountPanel
