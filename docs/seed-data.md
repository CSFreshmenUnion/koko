# シードデータ（架空）

mainのapp.seed_demoを使用する。実利用者がいる団体へ投入しない。接続先・コードのリビジョン・Alembic headを先に確認する。

## 団体と招待

```sh
docker compose exec -T api uv run --frozen alembic upgrade head
docker compose exec -T api uv run --frozen python -m app.invitations --create "サンプル研究会"
```

表示された団体ID/招待コードは必要な人だけに共有し、文書・Issue・コミットには書かない。再発行は `--rotate <団体ID>`。旧コードは無効化され、所属済みメンバーは維持される。

## デモデータ

```sh
docker compose exec -T api uv run --frozen python -m app.seed_demo --organization <団体ID>
```

架空メンバー6人、プロフィールタグ、投稿/返信12件、いいね、活動2件/成果を投入する。再実行で重複せず既存のデータは変更/削除しない。ローカル以外は `--allow-remote` が必要で、検証専用の団体に限る。

架空メンバーはSupabase Authアカウントではなくログインできない。通し確認するA/B/Cは別途認証して招待参加する。Cは別団体を用意する。

## F12との違い

mainのシードはフォローや削除済み会話の専用データを投入しない。F12コード/0010を反映後、架空利用者のAPI操作で必要な状態を作る。文書だけを更新してもmainのスキーマは0009のまま。0010のテストは既存開発DB/Supabaseと分離した専用DBで実施済み。
