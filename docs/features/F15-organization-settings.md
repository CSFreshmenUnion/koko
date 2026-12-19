# F15 団体プロフィール・アイコン設定

状態：ユーザー承認済み。PR #155でmainへ実装、記録069でクラウド0014適用と既存データ保持を確認済み。最新main `430d673` に含まれる。

## 目的

参加者がどの団体かを見分けられ、団体の目的や活動内容を把握できるようにする。設定画面を「基本情報」「招待」「メンバー権限」のまとまりで整理し、既存F14の管理操作と併せて扱う。

## 対象

- 団体名：必須、前後空白除去後1〜100文字。
- 団体紹介：任意、500文字以内。空に戻せる。
- 団体アイコン：設定・プレビュー・標準アイコンへ戻す。未設定/取得失敗時は団体名の先頭文字を表示する。
- 所属一覧、団体ヘッダー、管理画面に団体名/アイコンと紹介を反映する。個人の全体/団体プロフィールとは別に管理する。

## 確定した権限と保存

- 編集権限：activeな作成者と指定管理者。一般メンバーは閲覧だけ。
- アイコン：PNG/JPEG/WebP・2MiBまで。APIで形式・内容・縦横4096px以内/合計1600万画素以内を検証し、EXIFの向きを反映、最大256pxのPNGへ縮小・メタデータ除去して保存する。SVG/破損画像/形式偽装/上限超過は拒否。
- アイコン更新は、アップロード開始前と保存直前に短いDBトランザクションで権限を確認し、ネットワークからのストリーム受信と画像正規化の間はDB接続を保持しない。
- 既存Supabase PostgreSQLのorganization_iconsへ保存しRLSを有効にする。追加のservice_role等を各PCに配らない。画像取得もBearerと団体所属を必要とし、外部公開URLにしない。
- マイグレーション0014はorganizations.updated_atとorganization_iconsの追加のみ。downgradeでも追加データを削除せず保持する。

## API契約

- GET /api/v1/orgs/{organization_id}/profile：同団体のactiveメンバーへid/name/description/iconVersion/updatedAtを返す。
- PATCH /api/v1/orgs/{organization_id}/profile：name/descriptionを部分更新。空の更新・null・未知キーを拒否。変更できるのは作成者/指定管理者だけ。
- PUT /api/v1/orgs/{organization_id}/icon：画像本体をContent-Type image/png・image/jpeg・image/webpで送る。413 IMAGE_TOO_LARGE、400 INVALID_IMAGE、415 UNSUPPORTED_IMAGE_TYPEを共通エラー形式で返す。
- DELETE /api/v1/orgs/{organization_id}/icon：アイコンを標準表示へ戻す。団体そのものを削除しない。
- GET /api/v1/account/organizations/{organization_id}/icon：active所属の本人だけにPNGを返す。未設定/他団体は404。Cache-Control private,no-store / nosniff。FEは認証付きfetchからBlob URLを作り、切替/離脱時に破棄する。
- 団体一覧の応答へdescription/iconVersionを追加し、画像本体は一覧に含めない。更新後の現在タブは所属一覧/ヘッダーへ即反映、他タブは再取得時に反映する。

## 受入条件

- 保存と再取得/再読込で一致し、所属一覧と団体内の表示へ反映される。
- 一般メンバーは閲覧でき、更新は許可された管理者だけ。別団体/未所属/匿名による取得や更新を拒否する。
- 入力不正・保存失敗時に入力を保持し、二重送信を防ぐ。未保存の離脱を確認する。
- アイコンのプレビュー、標準表示への復帰、読込失敗時の代替表示を確認する。
- 375px・キーボード操作、他団体と個人プロフィールへ変更が波及しないことを確認する。
- API/DB/FEの仕様とテストを同時に更新し、専用ローカルDBで移行/認可を検証する。

クラウド適用前にはバックアップと既存データ照合を行う。DB削除やクラウドpytestは禁止。既存の管理者指定はF14の作成者限定のまま扱う。
