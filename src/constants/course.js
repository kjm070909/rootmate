// supabase/schema.sql의 제약과 같은 값이어야 한다
export const MAX_TITLE_LENGTH = 40
export const MIN_PUBLISH_PLACES = 2
// 코스 하나에 담을 수 있는 장소 수. 담을 때도 이 수를 넘지 못하게 막는다
export const MAX_COURSE_PLACES = 100
export const MIN_NICKNAME_LENGTH = 2
export const MAX_NICKNAME_LENGTH = 12
