# Issue全件の棚卸し

> この一覧はPR #141時点の棚卸し履歴。最新main `430d673` にはF15、話題別UI（#146/#147/#149）、F16（#148）、開発設定修正が追加済み。今回GitHubの全件・状態は再取得していないため、件数やOPEN/CLOSEDを最新と断定しない。コードの現在地は [status.md](status.md) を参照。GitHubの本文・状態は変更していない。

2026-12-19。全89件を取得し、開発/企画79件を本文同期。下表は79件の題名・状態・現在の扱い。相談/テスト等10件（#13/#14/#15/#16/#17/#20/#22/#28/#36/#50）は履歴を変えず対象外。現在の仕様と実装は[status](status.md)、[spec](spec.md)を優先する。

| Issue | 区分 | 状態 | 題名 | 現在の扱い |
| --- | --- | --- | --- | --- |
| [#1](https://github.com/CSFreshmenUnion/koko/issues/1) | 全体/旧計画 | CLOSED | [P0] 開発環境・CI・デプロイ | CLOSED維持・当時の受入範囲を保持 |
| [#2](https://github.com/CSFreshmenUnion/koko/issues/2) | BE | CLOSED | [バックエンド] Supabase Auth連携と団体参加API | CLOSED維持・当時の受入範囲を保持 |
| [#3](https://github.com/CSFreshmenUnion/koko/issues/3) | 全体/旧計画 | CLOSED | [P0] F02・F04 プロフィール・検索・推薦API | CLOSED維持・当時の受入範囲を保持 |
| [#4](https://github.com/CSFreshmenUnion/koko/issues/4) | 全体/旧計画 | CLOSED | [P0] F03・F05 つながり申請・承認とグラフAPI | CLOSED維持・当時の受入範囲を保持 |
| [#5](https://github.com/CSFreshmenUnion/koko/issues/5) | 全体/旧計画 | CLOSED | [P0] F05 活動募集・招待・参加API | CLOSED維持・当時の受入範囲を保持 |
| [#6](https://github.com/CSFreshmenUnion/koko/issues/6) | 全体/旧計画 | CLOSED | [P0] F06 共同活動・成果投稿API | CLOSED維持・当時の受入範囲を保持 |
| [#7](https://github.com/CSFreshmenUnion/koko/issues/7) | FE | CLOSED | [フロントエンド] ログイン・団体参加と画面のアクセス制御 | CLOSED維持・当時の受入範囲を保持 |
| [#8](https://github.com/CSFreshmenUnion/koko/issues/8) | 全体/旧計画 | CLOSED | [P0] F04・F05 ホーム・メンバー発見画面 | CLOSED維持・当時の受入範囲を保持 |
| [#9](https://github.com/CSFreshmenUnion/koko/issues/9) | 全体/旧計画 | CLOSED | [P0] F03 つながりマップ画面 | CLOSED維持・当時の受入範囲を保持 |
| [#10](https://github.com/CSFreshmenUnion/koko/issues/10) | 全体/旧計画 | CLOSED | [P0] F05・F06 活動募集・参加・成果投稿画面 | CLOSED維持・当時の受入範囲を保持 |
| [#11](https://github.com/CSFreshmenUnion/koko/issues/11) | 全体/旧計画 | CLOSED | [P0] MVPの統合・デモ通し | CLOSED維持・当時の受入範囲を保持 |
| [#18](https://github.com/CSFreshmenUnion/koko/issues/18) | FE | CLOSED | [フロントエンド] 共有フィールド・関連投稿・返信の画面設計 | CLOSED維持・当時の受入範囲を保持 |
| [#19](https://github.com/CSFreshmenUnion/koko/issues/19) | BE | CLOSED | [バックエンド] 投稿・返信・関連候補のAPIとDB設計 | CLOSED維持・当時の受入範囲を保持 |
| [#23](https://github.com/CSFreshmenUnion/koko/issues/23) | BE | CLOSED | [バックエンド] 投稿・返信・タグのDB構成 | CLOSED維持・当時の受入範囲を保持 |
| [#24](https://github.com/CSFreshmenUnion/koko/issues/24) | BE | CLOSED | [バックエンド] 投稿の作成・一覧・詳細API | CLOSED維持・当時の受入範囲を保持 |
| [#25](https://github.com/CSFreshmenUnion/koko/issues/25) | BE | CLOSED | [バックエンド] 返信の作成と会話の取得API | CLOSED維持・当時の受入範囲を保持 |
| [#26](https://github.com/CSFreshmenUnion/koko/issues/26) | BE | CLOSED | [バックエンド] 理由付きの関連投稿API | CLOSED維持・当時の受入範囲を保持 |
| [#27](https://github.com/CSFreshmenUnion/koko/issues/27) | FE | CLOSED | [バックエンド] MVPのAPI統合テストとフロント接続確認 | CLOSED維持・当時の受入範囲を保持 |
| [#29](https://github.com/CSFreshmenUnion/koko/issues/29) | FE | CLOSED | [フロントエンド] 共有フィールドと新規投稿フォーム | CLOSED維持・当時の受入範囲を保持 |
| [#30](https://github.com/CSFreshmenUnion/koko/issues/30) | FE | CLOSED | [フロントエンド] 投稿詳細と返信の表示・送信 | CLOSED維持・当時の受入範囲を保持 |
| [#31](https://github.com/CSFreshmenUnion/koko/issues/31) | FE | CLOSED | [フロントエンド] 理由付きの関連投稿を表示する | CLOSED維持・当時の受入範囲を保持 |
| [#32](https://github.com/CSFreshmenUnion/koko/issues/32) | FE | CLOSED | [フロントエンド] MVPの画面結合と2ユーザーでの確認 | CLOSED維持・当時の受入範囲を保持 |
| [#38](https://github.com/CSFreshmenUnion/koko/issues/38) | FE | CLOSED | [フロントエンド] 共通レイアウトとPR #35追加機能（泡UI・検索・いいね・設定等）の整理・実装 | CLOSED維持・当時の受入範囲を保持 |
| [#43](https://github.com/CSFreshmenUnion/koko/issues/43) | BE | CLOSED | [バックエンド] プロフィール別投稿・いいね一覧API | CLOSED維持・当時の受入範囲を保持 |
| [#44](https://github.com/CSFreshmenUnion/koko/issues/44) | FE | CLOSED | [フロントエンド] アカウント画面・いいね一覧 | CLOSED維持・当時の受入範囲を保持 |
| [#45](https://github.com/CSFreshmenUnion/koko/issues/45) | BE | CLOSED | [バックエンド] フォローAPI・DB | CLOSED維持・当時の受入範囲を保持 |
| [#46](https://github.com/CSFreshmenUnion/koko/issues/46) | FE | CLOSED | [フロントエンド] フォロー操作・一覧 | CLOSED維持・当時の受入範囲を保持 |
| [#47](https://github.com/CSFreshmenUnion/koko/issues/47) | BE | CLOSED | [バックエンド] 投稿編集・削除API | CLOSED維持・当時の受入範囲を保持 |
| [#48](https://github.com/CSFreshmenUnion/koko/issues/48) | FE | CLOSED | [フロントエンド] 投稿編集・削除画面 | CLOSED維持・当時の受入範囲を保持 |
| [#56](https://github.com/CSFreshmenUnion/koko/issues/56) | 全体/旧計画 | CLOSED | Issue：サイドバーの開閉UI・レスポンシブ対応の改善 | CLOSED維持・当時の受入範囲を保持 |
| [#57](https://github.com/CSFreshmenUnion/koko/issues/57) | FE | OPEN | [フロントエンド] 複数ログイン方式対応（Google・メール・Discord・GitHub・Slack） | FE実装/PKCE自動受入済み。実方式のログイン完了待ち。 |
| [#59](https://github.com/CSFreshmenUnion/koko/issues/59) | FE | CLOSED | [フロントエンド] 未ログイン時に「トップに戻る」でログイン画面に戻ってしまう | CLOSED維持・当時の受入範囲を保持 |
| [#60](https://github.com/CSFreshmenUnion/koko/issues/60) | FE | CLOSED | [フロントエンド] スマホでメニューを開いても別の画面を選べない | CLOSED維持・当時の受入範囲を保持 |
| [#61](https://github.com/CSFreshmenUnion/koko/issues/61) | FE | CLOSED | [フロントエンド] 投稿作成中にホームへ戻ると入力内容が確認なしで消える | CLOSED維持・当時の受入範囲を保持 |
| [#62](https://github.com/CSFreshmenUnion/koko/issues/62) | FE | CLOSED | [フロントエンド] ホームに戻ったときに検索条件と閲覧位置を復元する | CLOSED維持・当時の受入範囲を保持 |
| [#63](https://github.com/CSFreshmenUnion/koko/issues/63) | FE | CLOSED | [フロントエンド] 投稿の動きを止めても画面移動で再開する | CLOSED維持・当時の受入範囲を保持 |
| [#64](https://github.com/CSFreshmenUnion/koko/issues/64) | FE | CLOSED | [フロントエンド] スマホで投稿バブルに指を置いたまま縦スクロールできるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#65](https://github.com/CSFreshmenUnion/koko/issues/65) | FE | CLOSED | [フロントエンド] 重なった投稿バブルを元の配置に戻せるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#66](https://github.com/CSFreshmenUnion/koko/issues/66) | FE | CLOSED | [フロントエンド] 自己紹介が501文字のときに表示名とタグのエラーが出る | CLOSED維持・当時の受入範囲を保持 |
| [#67](https://github.com/CSFreshmenUnion/koko/issues/67) | FE | CLOSED | [フロントエンド] プロフィールのタグを追加して元に戻しても保存ボタンが有効になる | CLOSED維持・当時の受入範囲を保持 |
| [#68](https://github.com/CSFreshmenUnion/koko/issues/68) | FE | CLOSED | [フロントエンド] プロフィール編集を離れる前に未保存の変更を確認する | CLOSED維持・当時の受入範囲を保持 |
| [#69](https://github.com/CSFreshmenUnion/koko/issues/69) | FE | CLOSED | [フロントエンド] タグ検索で「#Python」と「Python」の結果が一致しない | CLOSED維持・当時の受入範囲を保持 |
| [#70](https://github.com/CSFreshmenUnion/koko/issues/70) | FE | CLOSED | [フロントエンド] 投稿詳細を閉じると書きかけの返信が失われる | CLOSED維持・当時の受入範囲を保持 |
| [#71](https://github.com/CSFreshmenUnion/koko/issues/71) | FE | CLOSED | [フロントエンド] 投稿・返信で送信できない理由を入力欄の近くに表示する | CLOSED維持・当時の受入範囲を保持 |
| [#72](https://github.com/CSFreshmenUnion/koko/issues/72) | FE | CLOSED | [フロントエンド] メンバーの投稿一覧から会話の詳細を開けるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#73](https://github.com/CSFreshmenUnion/koko/issues/73) | FE | CLOSED | [フロントエンド] バブルと一覧表示を切り替えて投稿者・時刻を見比べられるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#74](https://github.com/CSFreshmenUnion/koko/issues/74) | FE | CLOSED | [フロントエンド] 検索中の条件と入力中の条件を区別できるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#75](https://github.com/CSFreshmenUnion/koko/issues/75) | FE | CLOSED | [フロントエンド] 投稿者プロフィールからブラウザで戻ると開いていた会話が消える | CLOSED維持・当時の受入範囲を保持 |
| [#76](https://github.com/CSFreshmenUnion/koko/issues/76) | FE | CLOSED | [フロントエンド] ログイン画面のリンクが暗い背景に埋もれて読みにくい | CLOSED維持・当時の受入範囲を保持 |
| [#77](https://github.com/CSFreshmenUnion/koko/issues/77) | FE | CLOSED | [フロントエンド] タブのタイトルでログイン・ホーム・投稿作成を区別できるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#78](https://github.com/CSFreshmenUnion/koko/issues/78) | FE | CLOSED | [フロントエンド] サイドバーのリンクで新しいタブを開く操作を維持する | CLOSED維持・当時の受入範囲を保持 |
| [#88](https://github.com/CSFreshmenUnion/koko/issues/88) | BE | CLOSED | [バックエンド] [P1] DB接続障害を共通JSONエラーで返す | CLOSED維持・当時の受入範囲を保持 |
| [#89](https://github.com/CSFreshmenUnion/koko/issues/89) | BE | CLOSED | [バックエンド] [P1] DB疎通とスキーマ状態を確認するreadinessを用意する | CLOSED維持・当時の受入範囲を保持 |
| [#90](https://github.com/CSFreshmenUnion/koko/issues/90) | BE | OPEN | [バックエンド] [P2] メンバー一覧の取得件数に上限とページングを設ける | 上限/形式/FE移行契約が未決。 |
| [#91](https://github.com/CSFreshmenUnion/koko/issues/91) | BE | OPEN | [バックエンド] [P2] 活動一覧を上限付きで取得できるようにする | 旧活動の範囲・上限/順序が未決。 |
| [#92](https://github.com/CSFreshmenUnion/koko/issues/92) | BE | OPEN | [バックエンド] [P2] 活動内投稿の全件取得を見直す | 活動内投稿の範囲・順序が未決。 |
| [#93](https://github.com/CSFreshmenUnion/koko/issues/93) | BE | CLOSED | [バックエンド] [P1] 実行中SQL・ロック待ちのタイムアウトを設計する | CLOSED維持・当時の受入範囲を保持 |
| [#94](https://github.com/CSFreshmenUnion/koko/issues/94) | BE | CLOSED | [バックエンド] [P1] DBテストの誤接続と無実行成功を防止する | CLOSED維持・当時の受入範囲を保持 |
| [#95](https://github.com/CSFreshmenUnion/koko/issues/95) | BE | CLOSED | [バックエンド] [P2] リモートDB接続のTLS設定を検証する | CLOSED維持・当時の受入範囲を保持 |
| [#96](https://github.com/CSFreshmenUnion/koko/issues/96) | BE | CLOSED | [バックエンド] [P2] リクエスト単位で障害を追跡できるようにする | CLOSED維持・当時の受入範囲を保持 |
| [#97](https://github.com/CSFreshmenUnion/koko/issues/97) | BE | CLOSED | [バックエンド] [P2] フィード・関連候補の性能を架空データで計測する | CLOSED維持・当時の受入範囲を保持 |
| [#98](https://github.com/CSFreshmenUnion/koko/issues/98) | BE | CLOSED | [バックエンド] [P2] Supabase認証確認の遅延と障害時挙動を計測する | CLOSED維持・当時の受入範囲を保持 |
| [#99](https://github.com/CSFreshmenUnion/koko/issues/99) | BE | OPEN | [バックエンド] [P1] 採用OAuth方式の設定と実ログインを検証する | 設定有効。4OAuthの実ブラウザ完了未確認。 |
| [#100](https://github.com/CSFreshmenUnion/koko/issues/100) | BE | OPEN | [バックエンド] [P1] 実認証を通した複数ユーザー・別団体の最終確認をする | 代役Authの複数人E2E成功。実Supabase認証通しが残る。 |
| [#101](https://github.com/CSFreshmenUnion/koko/issues/101) | BE | OPEN | [バックエンド] [P1] 公開環境でのAPI・DB接続を検証する | ユーザー指示で外部公開保留。 |
| [#106](https://github.com/CSFreshmenUnion/koko/issues/106) | FE | CLOSED | [フロントエンド] 投稿関連度表示とコミュニティ泡フィールド（/posts/field・/related拡張対応） | 今回完了・自動受入済み |
| [#108](https://github.com/CSFreshmenUnion/koko/issues/108) | BE | CLOSED | [バックエンド]google認証のsupabase追加 | CLOSED維持・当時の受入範囲を保持 |
| [#112](https://github.com/CSFreshmenUnion/koko/issues/112) | BE | CLOSED | [バックエンド] 複数所属・団体プロフィールのDB移行 | CLOSED維持・当時の受入範囲を保持 |
| [#113](https://github.com/CSFreshmenUnion/koko/issues/113) | BE | CLOSED | [バックエンド] 全体プロフィール自動作成・所属一覧・複数団体参加API | CLOSED維持・当時の受入範囲を保持 |
| [#114](https://github.com/CSFreshmenUnion/koko/issues/114) | BE | CLOSED | [バックエンド] 全団体APIの団体明示と認可・旧API互換 | CLOSED維持・当時の受入範囲を保持 |
| [#115](https://github.com/CSFreshmenUnion/koko/issues/115) | BE | CLOSED | [バックエンド] 団体プロフィールの編集・作者表示・公開範囲の分離 | CLOSED維持・当時の受入範囲を保持 |
| [#116](https://github.com/CSFreshmenUnion/koko/issues/116) | BE | CLOSED | [バックエンド] 複数団体の移行・認可・同時操作の統合検証 | CLOSED維持・当時の受入範囲を保持 |
| [#117](https://github.com/CSFreshmenUnion/koko/issues/117) | FE | CLOSED | [フロントエンド] 本人用の全体プロフィール画面・自動設定案内 | 今回完了・自動受入済み |
| [#118](https://github.com/CSFreshmenUnion/koko/issues/118) | FE | CLOSED | [フロントエンド] 所属団体一覧・招待参加・初期プロフィール確認 | 今回完了・自動受入済み |
| [#119](https://github.com/CSFreshmenUnion/koko/issues/119) | FE | CLOSED | [フロントエンド] 団体URLとAPIクライアントをタブごとに分離 | 今回完了・自動受入済み |
| [#120](https://github.com/CSFreshmenUnion/koko/issues/120) | FE | CLOSED | [フロントエンド] 団体プロフィールの編集・閲覧と作者表示 | 今回完了・自動受入済み |
| [#121](https://github.com/CSFreshmenUnion/koko/issues/121) | FE | CLOSED | [フロントエンド] 団体別キャッシュ・下書き・全タブログアウトと2タブE2E | 今回完了・自動受入済み |
| [#127](https://github.com/CSFreshmenUnion/koko/issues/127) | FE | OPEN | [フロントエンド] F14・OAuth・コミュニティ表示の最終受入確認 | 自動ブラウザ受入成功。実OAuth/実認証の横断確認待ち。 |
| [#139](https://github.com/CSFreshmenUnion/koko/issues/139) | 全体/旧計画 | OPEN | [全体] 投稿にランダムな数字を割り当ててそれで宝くじをするギャンブル機能をつくりたい | 未承認の企画案。実装/必須範囲へ追加しない。 |
