# F12用サンプル（main未対応）

対象はローカルfeat/backend-social-management / 9ebd4f1。該当コミットでモデルと照合済みのJSONをコピーしたもの。文書だけを取り込んでもmainのAPIは変わらない。

post/posts-page/replies-page/relatedはupdatedAtとisDeletedを含む。post-deletedは会話内に残る空本文の印、post-edit-requestは本人部分編集、follow-stateは状態応答、member-pageはフォロー双方一覧の形式。

いいね一覧とプロフィール別投稿もPostPage形式を使う。APIと権限の詳細は [F12](../../features/F12-account-social-management.md) と [API](../../api.md)。
