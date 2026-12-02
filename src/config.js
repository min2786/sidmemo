// Supabase 연결 정보 (sidpms와 같은 프로젝트).
// publishable 키는 공개되어도 되는 키이고, 실제 보호는 memo_notes 테이블의 RLS 정책(본인 메모만)이 합니다.
// 절대로 service_role / secret 키를 넣지 마세요.
module.exports = {
  url: 'https://kndfopqaxcsirhthmawb.supabase.co',
  key: 'sb_publishable_HW84ooE_TPE_v8uYRq9zOQ_IL8jO-EQ'
};
