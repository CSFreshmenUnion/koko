# シードデータ（架空）

団体は「サンプル研究会」。`.env.example` を参考に環境を用意し、リポジトリ直下で実行する。

## 団体と招待コード

```sh
docker compose exec -T api uv run --frozen alembic upgrade head
docker compose exec -T api uv run --frozen python -m app.invitations --create "サンプル研究会"
```

初回に一度だけ実行し、表示される団体IDと招待コードを控える。コードを発行し直す場合は `--rotate <団体ID>` を使う。古いコードは使えなくなり、参加済みメンバーの所属は保持される。招待コードは必要な人にだけ共有し、文書やコミットに残さない。

## デモデータ

```sh
docker compose exec -T api uv run --frozen python -m app.seed_demo --organization <団体ID>
```

架空メンバー6人、プロフィールタグ、投稿と返信12件、いいね、活動2件と成果投稿を追加する。

- 再実行しても増えない。既存のデータは変更・削除しない。
- 接続先がローカル以外の場合は `--allow-remote` が必要。検証環境のデモ団体にだけ使い、実際の利用者がいる団体には使わない。
- 架空メンバーは Supabase Auth のアカウントではないため、ログインできない。デモでログインする人は招待コードで参加する。
