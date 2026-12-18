# F12反映前に分離したサンプル（履歴）

9ebd4f1でモデル照合したサンプルを分離保存した履歴。現在F12コードはmain反映済み。通常は[直上のサンプル](../README.md)とmainの契約テストを使う。未対応という古い状態を現在のmainへ適用しない。

post/posts-page/replies-page/relatedはupdatedAtとisDeletedを含む。post-deletedは会話内に残る空本文の印、post-edit-requestは本人部分編集、follow-stateは状態応答、member-pageはフォロー双方一覧の形式。

いいね一覧とプロフィール別投稿もPostPage形式を使う。APIと権限の詳細は [F12](../../features/F12-account-social-management.md) と [API](../../api.md)。
