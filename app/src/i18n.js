// Interface translations for the app: English (original), 繁體中文, 日本語, 한국어, 简体中文.
//
// How it works
// - Every English sentence the app shows is a key in STRINGS below. Each key maps to
//   [繁體中文, 日本語, 한국어, 简体中文]. {name} placeholders are filled in at render time.
// - Text that is saved in the database in English (exception details, resolutions,
//   connection problems, sync-history notes) is translated when a page is shown, by
//   matching it against the templates here. So old data translates too.
// - New or changed English text must be added here, or it shows in English.
// - Product names (Shopify, QuickBooks, SyncInbox), order numbers, entry IDs and amounts
//   stay as they are.

export const LANGS = [
  { code: 'en', name: 'English', sub: 'English' },
  { code: 'zh-Hant', name: '繁體中文', sub: 'Traditional Chinese' },
  { code: 'ja', name: '日本語', sub: 'Japanese' },
  { code: 'ko', name: '한국어', sub: 'Korean' },
  { code: 'zh-Hans', name: '简体中文', sub: 'Simplified Chinese' },
];
const COL = { 'zh-Hant': 0, ja: 1, ko: 2, 'zh-Hans': 3 };

const ALIASES = {
  en: 'en', 'en-us': 'en', 'en-gb': 'en',
  'zh-hant': 'zh-Hant', 'zh-tw': 'zh-Hant', 'zh-hk': 'zh-Hant', 'zh-mo': 'zh-Hant', 'zh-hant-tw': 'zh-Hant',
  'zh-hans': 'zh-Hans', 'zh-cn': 'zh-Hans', 'zh-sg': 'zh-Hans', 'zh-hans-cn': 'zh-Hans', zh: 'zh-Hans',
  ja: 'ja', 'ja-jp': 'ja', ko: 'ko', 'ko-kr': 'ko',
};
/** Turns ?lang / cookie / header values like "zh-TW" into one of LANGS' codes, or null. */
export function normLang(v) {
  if (!v) return null;
  const k = String(v).trim().toLowerCase().replace('_', '-');
  return ALIASES[k] || ALIASES[k.split('-')[0]] || null;
}
/** Best match from an Accept-Language header. */
export function fromAcceptLanguage(h) {
  const parts = String(h || '').split(',').map((p) => {
    const [tag, q] = p.trim().split(';q=');
    return { tag, q: q === undefined ? 1 : Number(q) };
  }).filter((p) => p.tag).sort((a, b) => b.q - a.q);
  for (const p of parts) { const l = normLang(p.tag); if (l) return l; }
  return null;
}

const STRINGS = {
  // ---- layout & language menu ----
  'Inbox': ['收件匣', '受信トレイ', '받은편지함', '收件箱'],
  'Settings': ['設定', '設定', '설정', '设置'],
  'Main': ['主選單', 'メイン', '메인', '主菜单'],
  'demo data': ['示範資料', 'デモデータ', '데모 데이터', '示例数据'],
  'Language': ['語言', '言語', '언어', '语言'],
  'Language: {name}': ['語言：{name}', '言語：{name}', '언어: {name}', '语言：{name}'],
  'Install': ['安裝', 'インストール', '설치', '安装'],
  'Error': ['錯誤', 'エラー', '오류', '错误'],
  'Billing': ['付費方案', '請求', '결제', '付费方案'],
  'Void duplicate': ['作廢重複記錄', '重複の取り消し', '중복 무효화', '作废重复记录'],
  'Not found': ['找不到', '見つかりません', '찾을 수 없음', '找不到'],
  'Order history': ['訂單紀錄', '注文履歴', '주문 기록', '订单记录'],

  // ---- exception types & fixes ----
  'Missing from books': ['帳本漏記', '帳簿に未計上', '장부에 누락', '账本漏记'],
  'Duplicate sale': ['重複入帳', '売上の重複', '매출 중복', '重复入账'],
  'Tax mismatch': ['稅額不符', '税額の不一致', '세금 불일치', '税额不符'],
  "Amount doesn't match": ['金額不符', '金額の不一致', '금액 불일치', '金额不符'],
  'Retry sync to post it now, or export CSV and post it by hand.': ['按「重新同步」立即補記，或匯出 CSV 手動入帳。', '「同期を再試行」で今すぐ計上するか、CSV を書き出して手動で計上してください。', '"동기화 재시도"로 지금 기장하거나, CSV를 내보내 직접 기장하세요.', '点“重新同步”立即补记，或导出 CSV 手动入账。'],
  'Void the extra copies and keep the first one.': ['作廢多出來的記錄，保留第一筆。', '余分な記録を取り消し、最初の 1 件を残してください。', '추가로 생긴 기록을 무효화하고 첫 번째 기록만 남기세요.', '作废多出来的记录，保留第一笔。'],
  'Check the tax mapping in your connector, then correct this entry in your books.': ['檢查同步工具的稅務對應設定，再到帳本修正這筆記錄。', '連携ツールの税の対応設定を確認してから、帳簿のこの記録を修正してください。', '연동 도구의 세금 매핑을 확인한 뒤, 장부에서 이 기록을 수정하세요.', '检查同步工具的税务对应设置，再到账本修正这笔记录。'],
  'Correct the entry in your books (often a discount or shipping line), then mark it resolved.': ['到帳本修正這筆記錄（通常是折扣或運費那一行），再標記為已解決。', '帳簿の記録を修正し（多くは割引か送料の行）、解決済みにしてください。', '장부에서 기록을 수정한 뒤(주로 할인이나 배송비 줄) 해결됨으로 표시하세요.', '到账本修正这笔记录（通常是折扣或运费那一行），再标记为已解决。'],

  // ---- exception details (saved in English, translated on display) ----
  'Created {date} · never reached your books': ['{date} 建立 · 從未進入帳本', '{date} 作成 · 帳簿に一度も計上されていません', '{date} 생성 · 장부에 한 번도 기록되지 않음', '{date} 创建 · 从未进入账本'],
  'Posted {n} times ({ids})': ['被記了 {n} 次（{ids}）', '{n} 回計上されています（{ids}）', '{n}번 기록됨 ({ids})', '被记了 {n} 次（{ids}）'],
  'Shopify tax {shop} vs books {books}': ['Shopify 稅額 {shop}，帳本 {books}', 'Shopify の税額 {shop}／帳簿 {books}', 'Shopify 세금 {shop} / 장부 {books}', 'Shopify 税额 {shop}，账本 {books}'],
  'Shopify total {shop} vs books {books} · the {discount} discount looks missing': ['Shopify 總額 {shop}，帳本 {books} · 看起來漏了 {discount} 的折扣', 'Shopify の合計 {shop}／帳簿 {books} · {discount} の割引が抜けているようです', 'Shopify 합계 {shop} / 장부 {books} · {discount} 할인이 빠진 것 같습니다', 'Shopify 总额 {shop}，账本 {books} · 看起来漏了 {discount} 的折扣'],
  'Shopify total {shop} vs books {books}': ['Shopify 總額 {shop}，帳本 {books}', 'Shopify の合計 {shop}／帳簿 {books}', 'Shopify 합계 {shop} / 장부 {books}', 'Shopify 总额 {shop}，账本 {books}'],

  // ---- resolutions ----
  'Marked fixed by you (the next check will confirm)': ['你標記為已修正（下次檢查會再確認）', 'あなたが修正済みにしました（次回のチェックで確認します）', '직접 수정됨으로 표시함 (다음 점검에서 확인)', '你标记为已修正（下次检查会再确认）'],
  'Ignored by you': ['你選擇忽略', 'あなたが無視しました', '직접 무시함', '你选择忽略'],
  'Fixed in your books (confirmed by check)': ['已在帳本修正（檢查已確認）', '帳簿で修正済み（チェックで確認済み）', '장부에서 수정됨 (점검으로 확인)', '已在账本修正（检查已确认）'],

  // ---- connection problems ----
  'SyncInbox lost access to your Shopify store. Reinstall the app to reconnect.': ['SyncInbox 無法再存取你的 Shopify 商店。請重新安裝 app 來重新連線。', 'SyncInbox が Shopify ストアにアクセスできなくなりました。アプリを再インストールして接続し直してください。', 'SyncInbox가 Shopify 스토어에 접근할 수 없게 되었습니다. 앱을 다시 설치해 연결하세요.', 'SyncInbox 无法再访问你的 Shopify 店铺。请重新安装 app 来重新连接。'],
  'Your QuickBooks connection is broken. Reconnect QuickBooks in Settings.': ['QuickBooks 連線中斷了。請到「設定」重新連接 QuickBooks。', 'QuickBooks との接続が切れています。「設定」で QuickBooks に接続し直してください。', 'QuickBooks 연결이 끊어졌습니다. 설정에서 QuickBooks를 다시 연결하세요.', 'QuickBooks 连接中断了。请到“设置”重新连接 QuickBooks。'],
  'No orders from the last {days} days reached your books. Your Shopify → QuickBooks connector may have stopped.': ['最近 {days} 天的訂單都沒有進入帳本。你的 Shopify → QuickBooks 同步工具可能停止運作了。', '過去 {days} 日間の注文が 1 件も帳簿に入っていません。Shopify → QuickBooks の連携ツールが止まっている可能性があります。', '최근 {days}일 동안의 주문이 하나도 장부에 들어오지 않았습니다. Shopify → QuickBooks 연동 도구가 멈췄을 수 있습니다.', '最近 {days} 天的订单都没有进入账本。你的 Shopify → QuickBooks 同步工具可能停止运行了。'],
  'Shop is not installed': ['商店尚未安裝', 'ストアにインストールされていません', '스토어에 설치되지 않음', '店铺尚未安装'],
  'Fix it': ['去修正', '修正する', '해결하기', '去修正'],

  // ---- inbox ----
  'Exception inbox': ['異常收件匣', '例外の受信トレイ', '예외 받은편지함', '异常收件箱'],
  '{n} to fix': ['{n} 筆待處理', '要対応 {n} 件', '{n}건 처리 필요', '{n} 笔待处理'],
  'All clear ✓': ['全部清空 ✓', 'すべて解決 ✓', '모두 해결 ✓', '全部清空 ✓'],
  'Check now': ['立即檢查', '今すぐチェック', '지금 점검', '立即检查'],
  'Export CSV': ['匯出 CSV', 'CSV を書き出す', 'CSV 내보내기', '导出 CSV'],
  'Status': ['狀態', 'ステータス', '상태', '状态'],
  'Exception type': ['異常類型', '例外の種類', '예외 유형', '异常类型'],
  'All': ['全部', 'すべて', '전체', '全部'],
  'Open': ['待處理', '未対応', '미해결', '待处理'],
  'Resolved': ['已解決', '解決済み', '해결됨', '已解决'],
  'Ignored': ['已忽略', '無視', '무시됨', '已忽略'],
  'Retry sync': ['重新同步', '同期を再試行', '동기화 재시도', '重新同步'],
  'Void extra copy…': ['作廢多出的記錄…', '余分な記録を取り消す…', '추가 기록 무효화…', '作废多出的记录…'],
  'Mark fixed': ['標記已修正', '修正済みにする', '수정됨으로 표시', '标记已修正'],
  'Ignore': ['忽略', '無視', '무시', '忽略'],
  'Reopen': ['重新開啟', '再オープン', '다시 열기', '重新打开'],
  'History': ['紀錄', '履歴', '기록', '记录'],
  'Order {name}': ['訂單 {name}', '注文 {name}', '주문 {name}', '订单 {name}'],
  'Fix: {fix}': ['建議：{fix}', '対処：{fix}', '해결: {fix}', '建议：{fix}'],
  '{time} UTC': ['{time}（UTC）', '{time}（UTC）', '{time} (UTC)', '{time}（UTC）'],
  'Nothing in this category.': ['這個類別沒有任何項目。', 'このカテゴリーには何もありません。', '이 유형에는 항목이 없습니다.', '这个类别没有任何项目。'],
  'Inbox zero. Every order checked made it into your books.': ['收件匣清空了。檢查過的每筆訂單都已進入帳本。', '受信トレイは空です。チェックした注文はすべて帳簿に入っています。', '받은편지함이 비었습니다. 점검한 주문이 모두 장부에 들어갔습니다.', '收件箱清空了。检查过的每笔订单都已进入账本。'],
  'No resolved items yet.': ['還沒有已解決的項目。', '解決済みの項目はまだありません。', '아직 해결된 항목이 없습니다.', '还没有已解决的项目。'],
  'No ignored items yet.': ['還沒有已忽略的項目。', '無視した項目はまだありません。', '아직 무시한 항목이 없습니다.', '还没有已忽略的项目。'],
  'Connect QuickBooks so SyncInbox can compare your orders with your books.': ['連接 QuickBooks，SyncInbox 才能比對你的訂單和帳本。', 'QuickBooks を接続すると、SyncInbox が注文と帳簿を照合できます。', 'QuickBooks를 연결하면 SyncInbox가 주문과 장부를 비교할 수 있습니다.', '连接 QuickBooks，SyncInbox 才能比对你的订单和账本。'],
  'Connect QuickBooks': ['連接 QuickBooks', 'QuickBooks を接続', 'QuickBooks 연결', '连接 QuickBooks'],
  'Reconnect QuickBooks': ['重新連接 QuickBooks', 'QuickBooks に再接続', 'QuickBooks 다시 연결', '重新连接 QuickBooks'],
  'Last checked {time} UTC': ['上次檢查：{time}（UTC）', '最終チェック：{time}（UTC）', '마지막 점검: {time} (UTC)', '上次检查：{time}（UTC）'],
  'Not checked yet': ['尚未檢查', 'まだチェックしていません', '아직 점검 전', '尚未检查'],
  'Orders from the last 30 days are checked every hour.': ['每小時檢查最近 30 天的訂單。', '過去 30 日間の注文を 1 時間ごとにチェックします。', '최근 30일 주문을 1시간마다 점검합니다.', '每小时检查最近 30 天的订单。'],

  // ---- void page ----
  'Void the extra copies of order {name}?': ['要作廢訂單 {name} 多出來的記錄嗎？', '注文 {name} の余分な記録を取り消しますか？', '주문 {name}의 추가 기록을 무효화할까요?', '要作废订单 {name} 多出来的记录吗？'],
  'This order was posted {n} times. SyncInbox will keep the first entry and <strong>void</strong> the others in QuickBooks. A voided entry stays in QuickBooks with a zero amount, so your accountant can still see it, but it can\'t be un-voided from SyncInbox.':
    ['這筆訂單被記了 {n} 次。SyncInbox 會保留第一筆，並在 QuickBooks 中<strong>作廢</strong>其他記錄。作廢的記錄會以 0 元留在 QuickBooks，會計師仍看得到，但無法從 SyncInbox 復原。',
     'この注文は {n} 回計上されています。SyncInbox は最初の記録を残し、ほかの記録を QuickBooks で<strong>取り消し（void）</strong>します。取り消した記録は金額 0 で QuickBooks に残るので会計士も確認できますが、SyncInbox から元に戻すことはできません。',
     '이 주문은 {n}번 기록되었습니다. SyncInbox는 첫 번째 기록을 남기고 나머지를 QuickBooks에서 <strong>무효화</strong>합니다. 무효화된 기록은 금액 0으로 QuickBooks에 남아 회계사도 볼 수 있지만, SyncInbox에서 되돌릴 수는 없습니다.',
     '这笔订单被记了 {n} 次。SyncInbox 会保留第一笔，并在 QuickBooks 中<strong>作废</strong>其他记录。作废的记录会以 0 元留在 QuickBooks，会计师仍看得到，但无法从 SyncInbox 恢复。'],
  'Entry': ['記錄', '記録', '기록', '记录'],
  'What happens': ['處理方式', '処理内容', '처리 방식', '处理方式'],
  'Kept': ['保留', '残す', '유지', '保留'],
  'Voided': ['作廢', '取り消し', '무효화', '作废'],
  'Void {n} copy': ['作廢 {n} 筆', '{n} 件を取り消す', '{n}건 무효화', '作废 {n} 笔'],
  'Void {n} copies': ['作廢 {n} 筆', '{n} 件を取り消す', '{n}건 무효화', '作废 {n} 笔'],
  'Cancel': ['取消', 'キャンセル', '취소', '取消'],

  // ---- order history ----
  '(tax {tax}, discount {discount}, created {date})': ['（稅額 {tax}，折扣 {discount}，建立於 {date}）', '（税額 {tax}、割引 {discount}、作成日 {date}）', '(세금 {tax}, 할인 {discount}, 생성일 {date})', '（税额 {tax}，折扣 {discount}，创建于 {date}）'],
  'Exceptions': ['異常', '例外', '예외', '异常'],
  'Type': ['類型', '種類', '유형', '类型'],
  'Detail': ['說明', '詳細', '상세', '说明'],
  'None.': ['沒有。', 'なし。', '없음.', '没有。'],
  'Sync history': ['同步紀錄', '同期の履歴', '동기화 기록', '同步记录'],
  'When (UTC)': ['時間（UTC）', '日時（UTC）', '시간 (UTC)', '时间（UTC）'],
  'Event': ['事件', 'イベント', '이벤트', '事件'],
  'No events yet.': ['還沒有任何紀錄。', 'まだ記録はありません。', '아직 기록이 없습니다.', '还没有任何记录。'],
  'Back to inbox': ['回到收件匣', '受信トレイに戻る', '받은편지함으로', '回到收件箱'],
  'Loading…': ['載入中…', '読み込み中…', '불러오는 중…', '加载中…'],
  'Opening Shopify to approve the charge…': ['正在開啟 Shopify 確認收費…', 'Shopify で料金を承認する画面を開いています…', '요금 승인을 위해 Shopify를 여는 중…', '正在打开 Shopify 确认收费…'],
  'Continue': ['繼續', '続ける', '계속', '继续'],
  'Need help?': ['需要協助？', 'お困りですか？', '도움이 필요하신가요?', '需要帮助？'],
  'Privacy policy': ['隱私權政策', 'プライバシーポリシー', '개인정보 처리방침', '隐私政策'],
  'Terms of service': ['服務條款', '利用規約', '서비스 약관', '服务条款'],
  // event names (stored as short codes)
  'detected': ['發現異常', '検出', '감지됨', '发现异常'],
  'reopened': ['重新開啟', '再オープン', '다시 열림', '重新打开'],
  'resolved': ['已解決', '解決', '해결됨', '已解决'],
  'retry': ['重新同步', '再同期', '동기화 재시도', '重新同步'],
  'retry-failed': ['重新同步失敗', '再同期に失敗', '동기화 재시도 실패', '重新同步失败'],
  'void': ['作廢', '取り消し', '무효화', '作废'],
  'void-failed': ['作廢失敗', '取り消しに失敗', '무효화 실패', '作废失败'],
  'marked fixed': ['標記已修正', '修正済みにした', '수정됨으로 표시', '标记已修正'],
  'ignored': ['忽略', '無視した', '무시함', '忽略'],
  'installed': ['已安裝', 'インストール', '설치됨', '已安装'],
  'quickbooks-connected': ['已連接 QuickBooks', 'QuickBooks 接続', 'QuickBooks 연결됨', '已连接 QuickBooks'],
  // history notes (stored in English)
  'Posted {id} for {amount}': ['已補記 {id}，金額 {amount}', '{id} を {amount} で計上', '{id}를 {amount}로 기장함', '已补记 {id}，金额 {amount}'],
  'Voided duplicate {id}': ['已作廢重複記錄 {id}', '重複した {id} を取り消し', '중복 기록 {id} 무효화', '已作废重复记录 {id}'],
  '{type} is back: {detail}': ['{type} 又出現了：{detail}', '{type} が再発：{detail}', '{type} 다시 발생: {detail}', '{type} 又出现了：{detail}'],
  '{type}: no longer found': ['{type}：已不再出現', '{type}：検出されなくなりました', '{type}: 더 이상 발견되지 않음', '{type}：已不再出现'],
  'App installed': ['App 已安裝', 'アプリをインストールしました', '앱 설치됨', 'App 已安装'],
  'Company {id}': ['公司 {id}', '会社 {id}', '회사 {id}', '公司 {id}'],
  '{type}: {detail}': ['{type}：{detail}', '{type}：{detail}', '{type}: {detail}', '{type}：{detail}'],

  // ---- settings ----
  'Alerts': ['通知', 'アラート', '알림', '通知'],
  'Send alerts to': ['通知寄到', 'アラートの送信先', '알림 받을 이메일', '通知发送到'],
  'When': ['何時寄', 'タイミング', '보내는 시점', '何时发送'],
  "Once a day, if there's anything new": ['每天一次（有新問題才寄）', '1 日 1 回（新しい問題があるときだけ）', '하루 한 번 (새 문제가 있을 때만)', '每天一次（有新问题才发）'],
  'As soon as a new problem appears': ['一出現新問題就寄', '新しい問題が見つかったらすぐ', '새 문제가 생기면 바로', '一出现新问题就发'],
  'Alert emails are written in the language picked at the top of the page: {name}.': ['通知信會使用頁面上方選的語言：{name}。', 'アラートメールはページ上部で選んだ言語で届きます：{name}。', '알림 이메일은 페이지 위에서 고른 언어로 보내집니다: {name}.', '通知邮件会使用页面上方选的语言：{name}。'],
  'Save': ['儲存', '保存', '저장', '保存'],
  'QuickBooks': ['QuickBooks', 'QuickBooks', 'QuickBooks', 'QuickBooks'],
  'Connected (demo data)': ['已連接（示範資料）', '接続済み（デモデータ）', '연결됨 (데모 데이터)', '已连接（示例数据）'],
  'Connected · company {id}': ['已連接 · 公司 {id}', '接続済み · 会社 {id}', '연결됨 · 회사 {id}', '已连接 · 公司 {id}'],
  'Not connected': ['尚未連接', '未接続', '연결 안 됨', '尚未连接'],
  'Plan': ['方案', 'プラン', '요금제', '方案'],
  'Demo mode — no billing.': ['示範模式，不收費。', 'デモモードのため請求はありません。', '데모 모드라 결제가 없습니다.', '演示模式，不收费。'],
  'Active · US${price}/month, billed by Shopify': ['使用中 · 每月 US${price}，由 Shopify 收費', '有効 · 月額 US${price}（Shopify 経由で請求）', '이용 중 · 월 US${price}, Shopify에서 청구', '使用中 · 每月 US${price}，由 Shopify 收费'],
  'Not subscribed': ['尚未訂閱', '未登録', '구독 안 함', '尚未订阅'],

  // ---- install & errors ----
  'Install SyncInbox from the Shopify App Store. It then opens inside your Shopify admin, under Apps.': ['請從 Shopify App Store 安裝 SyncInbox，安裝後會在 Shopify 後台的「應用程式」裡打開。', 'Shopify App Store から SyncInbox をインストールしてください。インストール後は Shopify 管理画面の「アプリ」から開けます。', 'Shopify App Store에서 SyncInbox를 설치하세요. 설치 후 Shopify 관리자의 앱 메뉴에서 열 수 있습니다.', '请从 Shopify App Store 安装 SyncInbox，安装后会在 Shopify 后台的“应用”里打开。'],
  'Open the Shopify App Store': ['前往 Shopify App Store', 'Shopify App Store を開く', 'Shopify App Store 열기', '前往 Shopify App Store'],
  'Install SyncInbox': ['安裝 SyncInbox', 'SyncInbox をインストール', 'SyncInbox 설치', '安装 SyncInbox'],
  'Server setup is incomplete: {problems}': ['伺服器設定尚未完成：{problems}', 'サーバーの設定が完了していません：{problems}', '서버 설정이 완료되지 않았습니다: {problems}', '服务器设置尚未完成：{problems}'],
  'Back': ['返回', '戻る', '돌아가기', '返回'],
  'Invalid store address': ['商店網址不正確', 'ストアのアドレスが正しくありません', '스토어 주소가 올바르지 않습니다', '店铺网址不正确'],
  'Use your-store.myshopify.com.': ['請輸入 your-store.myshopify.com 格式。', 'your-store.myshopify.com の形式で入力してください。', 'your-store.myshopify.com 형식으로 입력하세요.', '请输入 your-store.myshopify.com 格式。'],
  'Install failed': ['安裝失敗', 'インストールに失敗しました', '설치 실패', '安装失败'],
  'The request could not be verified. Please start the install again from Shopify.': ['無法驗證這個請求。請從 Shopify 重新開始安裝。', 'リクエストを確認できませんでした。Shopify からもう一度インストールしてください。', '요청을 확인할 수 없습니다. Shopify에서 설치를 다시 시작하세요.', '无法验证这个请求。请从 Shopify 重新开始安装。'],
  'Subscription not active': ['訂閱尚未啟用', 'サブスクリプションが有効ではありません', '구독이 활성화되지 않았습니다', '订阅尚未启用'],
  'The subscription was not approved. You can try again any time.': ['訂閱沒有被核准。你隨時可以再試一次。', 'サブスクリプションが承認されませんでした。いつでもやり直せます。', '구독이 승인되지 않았습니다. 언제든 다시 시도할 수 있습니다.', '订阅没有被批准。你随时可以再试一次。'],
  'That exception no longer exists.': ['這個異常已經不存在了。', 'この例外はもう存在しません。', '이 예외는 더 이상 없습니다.', '这个异常已经不存在了。'],
  'Something went wrong': ['發生錯誤', '問題が発生しました', '문제가 발생했습니다', '出错了'],
  'Please try again. If it keeps happening, contact support.': ['請再試一次。如果一直發生，請聯絡客服。', 'もう一度お試しください。繰り返し起きる場合はサポートにご連絡ください。', '다시 시도해 주세요. 계속 발생하면 고객 지원에 문의하세요.', '请再试一次。如果一直发生，请联系客服。'],
  'That page does not exist.': ['這個頁面不存在。', 'このページは存在しません。', '이 페이지는 없습니다.', '这个页面不存在。'],

  // ---- flash messages ----
  'Subscription active. Next: connect QuickBooks.': ['訂閱已啟用。下一步：連接 QuickBooks。', 'サブスクリプションが有効になりました。次は QuickBooks を接続してください。', '구독이 활성화되었습니다. 다음 단계: QuickBooks 연결.', '订阅已启用。下一步：连接 QuickBooks。'],
  'Demo mode uses sample QuickBooks data.': ['示範模式使用範例 QuickBooks 資料。', 'デモモードではサンプルの QuickBooks データを使います。', '데모 모드는 샘플 QuickBooks 데이터를 사용합니다.', '演示模式使用示例 QuickBooks 数据。'],
  'QuickBooks connection could not be verified. Please try again.': ['無法驗證 QuickBooks 連線，請再試一次。', 'QuickBooks との接続を確認できませんでした。もう一度お試しください。', 'QuickBooks 연결을 확인할 수 없습니다. 다시 시도해 주세요.', '无法验证 QuickBooks 连接，请再试一次。'],
  'QuickBooks connected. First check done: {n} problem found.': ['QuickBooks 已連接。第一次檢查完成：發現 {n} 個問題。', 'QuickBooks を接続しました。初回チェック完了：問題 {n} 件。', 'QuickBooks가 연결되었습니다. 첫 점검 완료: 문제 {n}건.', 'QuickBooks 已连接。第一次检查完成：发现 {n} 个问题。'],
  'QuickBooks connected. First check done: {n} problems found.': ['QuickBooks 已連接。第一次檢查完成：發現 {n} 個問題。', 'QuickBooks を接続しました。初回チェック完了：問題 {n} 件。', 'QuickBooks가 연결되었습니다. 첫 점검 완료: 문제 {n}건.', 'QuickBooks 已连接。第一次检查完成：发现 {n} 个问题。'],
  'Connect QuickBooks first.': ['請先連接 QuickBooks。', '先に QuickBooks を接続してください。', '먼저 QuickBooks를 연결하세요.', '请先连接 QuickBooks。'],
  'Checked {orders} orders: {opened} new, {resolved} fixed.': ['已檢查 {orders} 筆訂單：新問題 {opened} 個，已修正 {resolved} 個。', '{orders} 件の注文をチェック：新しい問題 {opened} 件、修正済み {resolved} 件。', '주문 {orders}건 점검: 새 문제 {opened}건, 수정됨 {resolved}건.', '已检查 {orders} 笔订单：新问题 {opened} 个，已修正 {resolved} 个。'],
  'Retry sync only applies to open missing orders.': ['「重新同步」只適用於待處理的漏記訂單。', '「同期を再試行」は未対応の未計上注文にのみ使えます。', '"동기화 재시도"는 미해결 누락 주문에만 쓸 수 있습니다.', '“重新同步”只适用于待处理的漏记订单。'],
  "Couldn't post order {name}: {error}": ['無法補記訂單 {name}：{error}', '注文 {name} を計上できませんでした：{error}', '주문 {name}을(를) 기장하지 못했습니다: {error}', '无法补记订单 {name}：{error}'],
  'Order {name} is now in your books.': ['訂單 {name} 已經進入帳本。', '注文 {name} が帳簿に入りました。', '주문 {name}이(가) 장부에 들어갔습니다.', '订单 {name} 已经进入账本。'],
  'Order {name} was posted, but the check still sees a problem. See its history.': ['訂單 {name} 已補記，但檢查仍發現問題。請看它的紀錄。', '注文 {name} を計上しましたが、まだ問題が検出されています。履歴を確認してください。', '주문 {name}을(를) 기장했지만 점검에서 아직 문제가 보입니다. 기록을 확인하세요.', '订单 {name} 已补记，但检查仍发现问题。请看它的记录。'],
  'Nothing to void for this item.': ['這個項目沒有可作廢的記錄。', 'この項目に取り消す記録はありません。', '이 항목에는 무효화할 기록이 없습니다.', '这个项目没有可作废的记录。'],
  'Nothing was voided.': ['沒有作廢任何記錄。', '何も取り消していません。', '아무것도 무효화하지 않았습니다.', '没有作废任何记录。'],
  "Couldn't void {id}: {error}": ['無法作廢 {id}：{error}', '{id} を取り消せませんでした：{error}', '{id}을(를) 무효화하지 못했습니다: {error}', '无法作废 {id}：{error}'],
  'Removed {n} duplicate of order {name}.': ['已移除訂單 {name} 的 {n} 筆重複記錄。', '注文 {name} の重複 {n} 件を削除しました。', '주문 {name}의 중복 기록 {n}건을 정리했습니다.', '已移除订单 {name} 的 {n} 笔重复记录。'],
  'Removed {n} duplicates of order {name}.': ['已移除訂單 {name} 的 {n} 筆重複記錄。', '注文 {name} の重複 {n} 件を削除しました。', '주문 {name}의 중복 기록 {n}건을 정리했습니다.', '已移除订单 {name} 的 {n} 笔重复记录。'],
  "If QuickBooks won't void a copy (it refuses for some receipts when QuickBooks Payments is on), SyncInbox deletes that copy instead. The kept entry is never changed.": ['如果 QuickBooks 不讓某筆複本作廢（開啟 QuickBooks Payments 時，部分收據會被拒絕），SyncInbox 會改為刪除那筆複本。保留的那筆不會被更動。', 'QuickBooks が複製の取り消しを拒否した場合（QuickBooks Payments が有効なとき一部の領収書で起こります）、SyncInbox はその複製を削除します。残す記録は変更しません。', 'QuickBooks가 사본의 무효화를 거부하면(QuickBooks Payments를 켠 경우 일부 영수증에서 발생) SyncInbox가 그 사본을 삭제합니다. 남기는 기록은 바뀌지 않습니다.', '如果 QuickBooks 不让某笔副本作废（开启 QuickBooks Payments 时，部分收据会被拒绝），SyncInbox 会改为删除那笔副本。保留的那笔不会被更改。'],
  'Voided {n} duplicate of order {name}.': ['已作廢訂單 {name} 的 {n} 筆重複記錄。', '注文 {name} の重複 {n} 件を取り消しました。', '주문 {name}의 중복 기록 {n}건을 무효화했습니다.', '已作废订单 {name} 的 {n} 笔重复记录。'],
  'Voided {n} duplicates of order {name}.': ['已作廢訂單 {name} 的 {n} 筆重複記錄。', '注文 {name} の重複 {n} 件を取り消しました。', '주문 {name}의 중복 기록 {n}건을 무효화했습니다.', '已作废订单 {name} 的 {n} 笔重复记录。'],
  'Order {name}: marked fixed.': ['訂單 {name}：已標記為修正。', '注文 {name}：修正済みにしました。', '주문 {name}: 수정됨으로 표시했습니다.', '订单 {name}：已标记为修正。'],
  'Order {name}: ignored.': ['訂單 {name}：已忽略。', '注文 {name}：無視しました。', '주문 {name}: 무시했습니다.', '订单 {name}：已忽略。'],
  'Order {name}: reopened.': ['訂單 {name}：已重新開啟。', '注文 {name}：再オープンしました。', '주문 {name}: 다시 열었습니다.', '订单 {name}：已重新打开。'],
  'Please enter a valid email.': ['請輸入有效的 email。', '有効なメールアドレスを入力してください。', '올바른 이메일을 입력하세요.', '请输入有效的邮箱。'],
  'Settings saved.': ['設定已儲存。', '設定を保存しました。', '설정을 저장했습니다.', '设置已保存。'],

  // ---- plans & referral codes ----
  'Founding member · US${price}/month': ['創始會員 · 每月 US${price}', '創設メンバー · 月額 US${price}', '창립 회원 · 월 US${price}', '创始会员 · 每月 US${price}'],
  'Referral price · US${price}/month (code {code})': ['推薦價 · 每月 US${price}（推薦碼 {code}）', '紹介価格 · 月額 US${price}（コード {code}）', '추천 가격 · 월 US${price} (코드 {code})', '推荐价 · 每月 US${price}（推荐码 {code}）'],
  'Standard · US${price}/month': ['一般方案 · 每月 US${price}', '通常プラン · 月額 US${price}', '일반 요금제 · 월 US${price}', '标准方案 · 每月 US${price}'],
  'Have a referral code from another seller? Enter it to pay US${price}/month from now on.': ['有其他賣家給你的推薦碼嗎？輸入後，之後每個月只要 US${price}。', 'ほかのセラーから紹介コードをもらいましたか？入力すると、今後は月額 US${price} になります。', '다른 판매자에게 받은 추천 코드가 있나요? 입력하면 앞으로 매달 US${price}입니다.', '有其他卖家给你的推荐码吗？输入后，之后每个月只要 US${price}。'],
  'Use code': ['使用推薦碼', 'コードを使う', '코드 사용', '使用推荐码'],
  "You're using referral code {code}.": ['你正在使用推薦碼 {code}。', '紹介コード {code} を使用中です。', '추천 코드 {code}를 사용 중입니다.', '你正在使用推荐码 {code}。'],
  'You already have the lowest price, so a referral code would not lower it.': ['你已經是最低價，推薦碼不會再降低價格。', 'すでに最安の価格なので、紹介コードで安くはなりません。', '이미 가장 낮은 가격이라 추천 코드로 더 내려가지 않습니다.', '你已经是最低价，推荐码不会再降低价格。'],
  'Referral code': ['推薦碼', '紹介コード', '추천 코드', '推荐码'],
  'Your code:': ['你的推薦碼：', 'あなたのコード：', '내 코드:', '你的推荐码：'],
  'Sellers who use your code pay US${price}/month instead of US${standard}.': ['使用你推薦碼的賣家，每月只要 US${price}（原價 US${standard}）。', 'あなたのコードを使ったセラーは、月額 US${standard} ではなく US${price} になります。', '내 코드를 사용한 판매자는 월 US${standard} 대신 US${price}를 냅니다.', '使用你推荐码的卖家，每月只要 US${price}（原价 US${standard}）。'],
  'Share link:': ['分享連結：', '共有リンク：', '공유 링크:', '分享链接：'],
  "You're one of the first sellers on the waitlist, so you get the founding price.": ['你是等候名單上最早的賣家之一，所以享有創始價。', 'ウェイトリストの最初のセラーのひとりなので、創設価格が適用されます。', '대기자 명단의 첫 판매자 중 한 명이라 창립 가격이 적용됩니다.', '你是等候名单上最早的卖家之一，所以享有创始价。'],
  'Referral code {code} gives you the referral price.': ['推薦碼 {code} 讓你享有推薦價。', '紹介コード {code} により紹介価格が適用されます。', '추천 코드 {code}로 추천 가격이 적용됩니다.', '推荐码 {code} 让你享有推荐价。'],
  'Your plan': ['你的方案', 'あなたのプラン', '내 요금제', '你的方案'],
  ' / month': [' / 月', ' / 月', ' / 월', ' / 月'],
  'The first {days} days are free. Shopify adds the fee to your Shopify bill after that; cancel before then and you pay nothing.': ['前 {days} 天免費。之後月費會加在你的 Shopify 帳單裡；在這之前取消不用付任何費用。', '最初の {days} 日間は無料です。その後、料金は Shopify の請求書に追加されます。それまでに解約すれば料金はかかりません。', '처음 {days}일은 무료입니다. 그 후 요금이 Shopify 청구서에 추가되며, 그 전에 해지하면 요금이 없습니다.', '前 {days} 天免费。之后月费会加在你的 Shopify 账单里；在此之前取消无需支付任何费用。'],
  'Referral code from another seller (optional) — pay US${price}/month instead of US${standard}': ['其他賣家的推薦碼（選填），每月只要 US${price}，不是 US${standard}', 'ほかのセラーの紹介コード（任意）— 月額 US${standard} ではなく US${price} に', '다른 판매자의 추천 코드(선택) — 월 US${standard} 대신 US${price}', '其他卖家的推荐码（选填），每月只要 US${price}，不是 US${standard}'],
  'Continue to approve in Shopify': ['前往 Shopify 確認訂閱', 'Shopify で承認に進む', 'Shopify에서 승인하기', '前往 Shopify 确认订阅'],
  'A referral code is 4 letters or numbers.': ['推薦碼是 4 個英文字母或數字。', '紹介コードは英数字 4 文字です。', '추천 코드는 영문자나 숫자 4자리입니다.', '推荐码是 4 个英文字母或数字。'],
  "That referral code doesn't exist.": ['找不到這個推薦碼。', 'その紹介コードは存在しません。', '없는 추천 코드입니다.', '找不到这个推荐码。'],
  "You can't use your own referral code.": ['不能使用自己的推薦碼。', '自分の紹介コードは使えません。', '자신의 추천 코드는 사용할 수 없습니다.', '不能使用自己的推荐码。'],
  'Your price is now US${price}/month.': ['你的月費現在是 US${price}。', '月額料金が US${price} になりました。', '이제 월 요금은 US${price}입니다.', '你的月费现在是 US${price}。'],
  'plan-changed': ['更換方案', 'プラン変更', '요금제 변경', '更换方案'],

  'Referrer price · US${price}/month (a seller used your code)': ['推薦人價 · 每月 US${price}（有賣家用了你的推薦碼）', '紹介者価格 · 月額 US${price}（あなたのコードが使われました）', '추천인 가격 · 월 US${price} (내 코드가 사용됨)', '推荐人价 · 每月 US${price}（有卖家用了你的推荐码）'],
  'A seller who used your referral code has subscribed, so you get the referrer price.': ['有使用你推薦碼的賣家已經訂閱，所以你享有推薦人價。', 'あなたの紹介コードを使ったセラーが購読したので、紹介者価格が適用されます。', '내 추천 코드를 쓴 판매자가 구독해서 추천인 가격이 적용됩니다.', '有使用你推荐码的卖家已经订阅，所以你享有推荐人价。'],
  'You qualify for a lower price.': ['你符合更低的價格。', 'より安い価格の対象です。', '더 낮은 가격이 적용됩니다.', '你符合更低的价格。'],
  'Your price can drop to US${price}/month.': ['你的月費可以降到 US${price}。', '月額料金を US${price} に下げられます。', '월 요금을 US${price}로 낮출 수 있습니다.', '你的月费可以降到 US${price}。'],
  'Lower my price to US${price}/month': ['把月費降到 US${price}', '月額を US${price} に下げる', '월 요금을 US${price}로 낮추기', '把月费降到 US${price}'],
  'Shopify will ask you to approve the new price.': ['Shopify 會請你確認新的價格。', 'Shopify で新しい価格の承認を求められます。', 'Shopify에서 새 가격을 승인하라고 요청합니다.', 'Shopify 会请你确认新的价格。'],
  'You already have the lowest price you qualify for.': ['你已經是能享有的最低價。', 'すでに対象となる最安の価格です。', '이미 받을 수 있는 가장 낮은 가격입니다.', '你已经是能享有的最低价。'],
  'When a seller who used your code subscribes, your own price drops to US${price}/month.': ['有賣家用你的推薦碼訂閱後，你自己的月費會降到 US${price}。', 'あなたのコードを使ったセラーが購読すると、あなたの月額は US${price} に下がります。', '내 코드를 쓴 판매자가 구독하면 내 월 요금이 US${price}로 내려갑니다.', '有卖家用你的推荐码订阅后，你自己的月费会降到 US${price}。'],
  'Founding': ['創始', '創設', '창립', '创始'],
  'Referral (used a code)': ['推薦價（用了推薦碼）', '紹介価格（コードを使用）', '추천 가격 (코드 사용)', '推荐价（用了推荐码）'],
  'Referrer (code was used)': ['推薦人價（推薦碼被使用）', '紹介者価格（コードが使われた）', '추천인 가격 (코드가 사용됨)', '推荐人价（推荐码被使用）'],
  'Standard': ['一般', '通常', '일반', '标准'],
  'price-drop-offered': ['可降價通知', '値下げのお知らせ', '가격 인하 안내', '可降价通知'],
  'SyncInbox: a seller used your code — your price can drop to US${price}/month': ['SyncInbox：有賣家用了你的推薦碼，你的月費可以降到 US${price}', 'SyncInbox：あなたのコードが使われました — 月額を US${price} に下げられます', 'SyncInbox: 판매자가 내 코드를 사용했습니다 — 월 요금을 US${price}로 낮출 수 있습니다', 'SyncInbox：有卖家用了你的推荐码，你的月费可以降到 US${price}'],
  'A seller who used your referral code {code} has subscribed to SyncInbox. Thank you!': ['有賣家用你的推薦碼 {code} 訂閱了 SyncInbox，謝謝你！', 'あなたの紹介コード {code} を使ったセラーが SyncInbox を購読しました。ありがとうございます！', '내 추천 코드 {code}를 쓴 판매자가 SyncInbox를 구독했습니다. 감사합니다!', '有卖家用你的推荐码 {code} 订阅了 SyncInbox，谢谢你！'],
  'Your price can drop from US${from}/month to US${to}/month.': ['你的月費可以從 US${from} 降到 US${to}。', '月額料金を US${from} から US${to} に下げられます。', '월 요금을 US${from}에서 US${to}로 낮출 수 있습니다.', '你的月费可以从 US${from} 降到 US${to}。'],
  'Approve the new price here: {url}': ['在這裡確認新價格：{url}', '新しい価格の承認はこちら：{url}', '새 가격 승인하기: {url}', '在这里确认新价格：{url}'],

  // ---- owner stats (/admin) ----
  'Owner stats': ['經營統計', 'オーナー統計', '운영 통계', '经营统计'],
  'Admin password (ADMIN_TOKEN)': ['管理密碼（ADMIN_TOKEN）', '管理パスワード（ADMIN_TOKEN）', '관리 비밀번호 (ADMIN_TOKEN)', '管理密码（ADMIN_TOKEN）'],
  'Sign in': ['登入', 'ログイン', '로그인', '登录'],
  'Sign out': ['登出', 'ログアウト', '로그아웃', '退出登录'],
  'Wrong password.': ['密碼錯誤。', 'パスワードが違います。', '비밀번호가 틀렸습니다.', '密码错误。'],
  'Set ADMIN_TOKEN on the server to use this page.': ['要在伺服器設定 ADMIN_TOKEN 才能使用這一頁。', 'このページを使うには、サーバーに ADMIN_TOKEN を設定してください。', '이 페이지를 쓰려면 서버에 ADMIN_TOKEN을 설정하세요.', '要在服务器设置 ADMIN_TOKEN 才能使用这一页。'],
  'Waitlist': ['等候名單', 'ウェイトリスト', '대기자 명단', '等候名单'],
  'Founding places used': ['創始名額已用', '創設枠の使用数', '창립 회원 자리 사용', '创始名额已用'],
  'Referral codes used': ['推薦碼使用次數', '紹介コードの使用数', '추천 코드 사용 횟수', '推荐码使用次数'],
  'Installed stores': ['已安裝的商店', 'インストール済みストア', '설치한 스토어', '已安装的店铺'],
  'Paying or in trial': ['付費或試用中', '有料または試用中', '유료 또는 체험 중', '付费或试用中'],
  'Monthly revenue once trials end (US$)': ['試用結束後的月收入（US$）', '試用終了後の月間収益（US$）', '체험 종료 후 월 수익 (US$)', '试用结束后的月收入（US$）'],
  'Not installed yet': ['還沒安裝', '未インストール', '아직 설치 안 함', '还没安装'],
  'Installed': ['已安裝', 'インストール済み', '설치함', '已安装'],
  'Uninstalled': ['已移除', 'アンインストール済み', '삭제함', '已移除'],
  'Export waitlist (CSV)': ['匯出等候名單（CSV）', 'ウェイトリストを書き出す（CSV）', '대기자 명단 내보내기 (CSV)', '导出等候名单（CSV）'],
  'Founding members (first {n} on the waitlist)': ['創始會員（等候名單前 {n} 位）', '創設メンバー（ウェイトリストの先着 {n} 名）', '창립 회원 (대기자 명단 선착순 {n}명)', '创始会员（等候名单前 {n} 位）'],
  'They get US${price}/month automatically when they install, matched by store address or email.': ['他們安裝時會自動以每月 US${price} 計費，用商店網址或 email 比對。', 'インストール時に、ストアのアドレスかメールで照合して自動的に月額 US${price} になります。', '설치할 때 스토어 주소나 이메일로 확인해 자동으로 월 US${price}가 적용됩니다.', '他们安装时会自动按每月 US${price} 计费，用店铺网址或 email 比对。'],
  'Store': ['商店', 'ストア', '스토어', '店铺'],
  'Code': ['推薦碼', 'コード', '코드', '推荐码'],
  'Signed up': ['登記日期', '登録日', '등록일', '登记日期'],
  'Stores by plan': ['各方案商店數', 'プラン別ストア数', '요금제별 스토어', '各方案店铺数'],
  'Top referrers': ['推薦最多的人', '紹介数の多いセラー', '추천을 가장 많이 한 판매자', '推荐最多的人'],
  'Signups by source': ['登記來源', '登録元', '등록 경로', '登记来源'],
  'Accounting tool': ['會計軟體', '会計ソフト', '회계 소프트웨어', '会计软件'],
  'Orders per month': ['每月訂單量', '月間注文数', '월 주문 수', '每月订单量'],
  'Would pay US$29/month': ['願意付 US$29／月', '月額 US$29 を払うか', '월 US$29 지불 의향', '愿意付 US$29／月'],
  'Page language': ['網頁語言', 'ページの言語', '페이지 언어', '网页语言'],
  'Import from Formspree': ['從 Formspree 匯入', 'Formspree から取り込む', 'Formspree에서 가져오기', '从 Formspree 导入'],
  'Signups collected before the app was online are only in Formspree. In Formspree, open the form and press Export, then paste the CSV here. Emails already on the list are skipped.': ['App 上線前收到的登記只存在 Formspree。到 Formspree 打開表單按 Export，再把 CSV 內容貼到這裡。已經在名單上的 email 會自動略過。', 'アプリ公開前の登録は Formspree にしかありません。Formspree でフォームを開いて Export を押し、CSV をここに貼り付けてください。すでにリストにあるメールはスキップされます。', '앱이 열리기 전에 받은 등록은 Formspree에만 있습니다. Formspree에서 양식을 열고 Export를 누른 뒤 CSV를 여기에 붙여 넣으세요. 이미 명단에 있는 이메일은 건너뜁니다.', 'App 上线前收到的登记只存在 Formspree。到 Formspree 打开表单点 Export，再把 CSV 内容粘贴到这里。已经在名单上的 email 会自动跳过。'],
  'Import': ['匯入', '取り込む', '가져오기', '导入'],
  'Imported {added} signups; {skipped} were already on the list; {bad} rows had no valid email.': ['已匯入 {added} 筆；{skipped} 筆已在名單上；{bad} 筆沒有有效的 email。', '{added} 件を取り込みました。{skipped} 件はすでにリストにあり、{bad} 件は有効なメールがありませんでした。', '{added}건을 가져왔습니다. {skipped}건은 이미 명단에 있었고, {bad}건은 올바른 이메일이 없었습니다.', '已导入 {added} 笔；{skipped} 笔已在名单上；{bad} 笔没有有效的 email。'],

  // ---- CSV ----
  'order': ['訂單', '注文', '주문', '订单'],
  'order_date': ['訂單日期', '注文日', '주문일', '订单日期'],
  'shopify_total': ['Shopify 總額', 'Shopify 合計', 'Shopify 합계', 'Shopify 总额'],
  'shopify_tax': ['Shopify 稅額', 'Shopify 税額', 'Shopify 세금', 'Shopify 税额'],
  'discount': ['折扣', '割引', '할인', '折扣'],
  'exception': ['異常', '例外', '예외', '异常'],
  'detail': ['說明', '詳細', '상세', '说明'],
  'suggested_fix': ['建議處理', '対処方法', '해결 방법', '建议处理'],
  'status': ['狀態', 'ステータス', '상태', '状态'],
  'first_seen_utc': ['首次發現（UTC）', '初回検出（UTC）', '최초 발견 (UTC)', '首次发现（UTC）'],

  // ---- emails ----
  'SyncInbox: {n} new sync problem in {shop}': ['SyncInbox：{shop} 有 {n} 個新的同步問題', 'SyncInbox：{shop} で新しい同期の問題が {n} 件', 'SyncInbox: {shop}에 새 동기화 문제 {n}건', 'SyncInbox：{shop} 有 {n} 个新的同步问题'],
  'SyncInbox: {n} new sync problems in {shop}': ['SyncInbox：{shop} 有 {n} 個新的同步問題', 'SyncInbox：{shop} で新しい同期の問題が {n} 件', 'SyncInbox: {shop}에 새 동기화 문제 {n}건', 'SyncInbox：{shop} 有 {n} 个新的同步问题'],
  'SyncInbox daily summary: {n} new, {open} open': ['SyncInbox 每日彙總：新增 {n} 個，待處理 {open} 個', 'SyncInbox 日次まとめ：新規 {n} 件、未対応 {open} 件', 'SyncInbox 일일 요약: 새 문제 {n}건, 미해결 {open}건', 'SyncInbox 每日汇总：新增 {n} 个，待处理 {open} 个'],
  '{n} new sync problem found in {shop}. {open} open in total.': ['{shop} 發現 {n} 個新的同步問題，目前共有 {open} 個待處理。', '{shop} で新しい同期の問題が {n} 件見つかりました。未対応は合計 {open} 件です。', '{shop}에서 새 동기화 문제 {n}건이 발견되었습니다. 미해결은 총 {open}건입니다.', '{shop} 发现 {n} 个新的同步问题，目前共有 {open} 个待处理。'],
  '{n} new sync problems found in {shop}. {open} open in total.': ['{shop} 發現 {n} 個新的同步問題，目前共有 {open} 個待處理。', '{shop} で新しい同期の問題が {n} 件見つかりました。未対応は合計 {open} 件です。', '{shop}에서 새 동기화 문제 {n}건이 발견되었습니다. 미해결은 총 {open}건입니다.', '{shop} 发现 {n} 个新的同步问题，目前共有 {open} 个待处理。'],
  'Open your inbox: {url}': ['打開收件匣：{url}', '受信トレイを開く：{url}', '받은편지함 열기: {url}', '打开收件箱：{url}'],
  'You get these as soon as a problem appears. Change it in Settings.': ['一出現問題就會寄這封信給你，可以在「設定」更改。', '問題が見つかるとすぐにこのメールが届きます。「設定」で変更できます。', '문제가 생기면 바로 이 메일을 보내 드립니다. 설정에서 바꿀 수 있습니다.', '一出现问题就会发这封信给你，可以在“设置”更改。'],
  'You get these once a day. Change it in Settings.': ['這封信每天寄一次，可以在「設定」更改。', 'このメールは 1 日 1 回届きます。「設定」で変更できます。', '이 메일은 하루에 한 번 보내 드립니다. 설정에서 바꿀 수 있습니다.', '这封信每天发一次，可以在“设置”更改。'],
  'SyncInbox: action needed — {problem}': ['SyncInbox：需要處理 — {problem}', 'SyncInbox：対応が必要です — {problem}', 'SyncInbox: 조치 필요 — {problem}', 'SyncInbox：需要处理 — {problem}'],
  "Until this is fixed, new orders may not reach your books and SyncInbox can't check them.": ['修好之前，新訂單可能無法進入帳本，SyncInbox 也無法檢查。', '修正されるまで、新しい注文が帳簿に入らない可能性があり、SyncInbox もチェックできません。', '해결될 때까지 새 주문이 장부에 들어가지 않을 수 있고, SyncInbox도 점검할 수 없습니다.', '修好之前，新订单可能无法进入账本，SyncInbox 也无法检查。'],
  'Fix it here: {url}': ['到這裡修正：{url}', 'こちらで修正：{url}', '여기에서 해결하세요: {url}', '到这里修正：{url}'],
};

// Templates (with {vars}) become regexes so English text saved in the database can be
// translated back. Longer templates first, so the most specific one wins.
const fill = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = Object.keys(STRINGS).filter((k) => /\{\w+\}/.test(k)).sort((a, b) => b.length - a.length).map((k) => {
  const names = [];
  const src = k.split(/(\{\w+\})/).map((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    if (m) { names.push(m[1]); return '(.+?)'; }
    return reEsc(part);
  }).join('');
  return { key: k, names, re: new RegExp('^' + src + '$', 's') };
});

/** Translate an English key, filling {vars}. Unknown keys come back in English. */
export function t(lang, key, vars) {
  const row = STRINGS[key];
  const s = row && lang !== 'en' && COL[lang] !== undefined ? row[COL[lang]] : key;
  return vars ? fill(s, vars) : s;
}
/** Picks the singular or plural English key by n, then translates. */
export const tn = (lang, one, many, n, vars = {}) => t(lang, n === 1 ? one : many, { n, ...vars });

/**
 * Translate free text that was saved in English (details, resolutions, history notes).
 * Exact matches first, then template matches; a {detail} or {type} part is translated too.
 * Anything not recognised is returned unchanged.
 */
export function tx(lang, text, typeLabel = (c) => c) {
  if (text === null || text === undefined || text === '' || lang === 'en') return text ?? '';
  const s = String(text);
  if (STRINGS[s]) return t(lang, s);
  for (const p of PATTERNS) {
    const m = p.re.exec(s);
    if (!m) continue;
    const vars = {};
    p.names.forEach((name, i) => {
      const v = m[i + 1];
      vars[name] = name === 'detail' ? tx(lang, v, typeLabel) : name === 'type' ? t(lang, typeLabel(v)) : v;
    });
    if (p.key === '{type}: {detail}' && vars.type === m[1]) return s; // not a known type: leave it
    return t(lang, p.key, vars);
  }
  return s;
}

/** For tests: every key and how many languages it has. */
export const _strings = STRINGS;
