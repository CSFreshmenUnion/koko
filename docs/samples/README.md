# APIサンプルの使い分け

- このディレクトリ直下のJSONはF12を含む現在のmain契約。mainのtest_contract_examples.pyがモデルと照合する。
- [f12-pending/](f12-pending/README.md) はF12反映前に分離した履歴サンプル。現在はmain側もupdatedAt/isDeleted等へ対応済み。
- 文書整理PRは新機能コードをマージしない。main用JSONへ未マージのフィールド/モデルを追加しない。

F12コードのmain反映時にルートサンプルと対応テストを同じ実装PRで更新する。全て架空データであり、認証トークン等を埋め込まない。
