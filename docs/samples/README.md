# APIサンプルの使い分け

- このディレクトリ直下のJSONはmain（PR #40/#41まで）の契約。mainのtest_contract_examples.pyがモデルと照合する。
- [f12-pending/](f12-pending/README.md) はローカル9ebd4f1の契約。updatedAt/isDeleted、フォロー・編集削除等を含み、mainコードではまだ使えない。
- 文書整理PRは新機能コードをマージしない。main用JSONへ未マージのフィールド/モデルを追加しない。

F12コードのmain反映時にルートサンプルと対応テストを同じ実装PRで更新する。全て架空データであり、認証トークン等を埋め込まない。
