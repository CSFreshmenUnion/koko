// Creates a Japanese sample project (hamburger menu, side-by-side cards) for a
// local dev user. Usage:
//   DATABASE_URI=... bash tools/run.bash src/wab/server/scripts/create-sample-project.ts
import { loadConfig } from "@/wab/server/config";
import { getLastBundleVersion } from "@/wab/server/db/BundleMigrator";
import { ensureDbConnection } from "@/wab/server/db/DbCon";
import { DbMgr, normalActor, SUPER_USER } from "@/wab/server/db/DbMgr";
import { Bundler } from "@/wab/shared/bundler";
import { ensure, spawn } from "@/wab/shared/common";
import { ComponentType } from "@/wab/shared/core/components";
import { codeLit } from "@/wab/shared/core/exprs";
import { createSite } from "@/wab/shared/core/sites";
import {
  mkInteraction,
  UpdateVariantOperations,
} from "@/wab/shared/core/states";
import { mkTplInlinedText, mkTplTagX } from "@/wab/shared/core/tpls";
import {
  EventHandler,
  TplNode,
  TplTag,
  VarRef,
} from "@/wab/shared/model/classes";
import { RSH } from "@/wab/shared/RuleSetHelpers";
import { TplMgr, VariantOptionsType } from "@/wab/shared/TplMgr";
import { $$$ } from "@/wab/shared/TplQuery";
import { ensureVariantSetting, getBaseVariant } from "@/wab/shared/Variants";
import { setTplVisibility, TplVisibility } from "@/wab/shared/visibility-utils";

const EMAIL = "user@example.com";
const NAME = "見本サイト（ハンバーガーメニュー）";

async function main() {
  const site = createSite();
  const tplMgr = new TplMgr({ site });
  const page = tplMgr.addComponent({
    type: ComponentType.Page,
    name: "Homepage",
  });
  const base = getBaseVariant(page);

  const style = <T extends TplNode>(tpl: T, styles: Record<string, string>) => {
    const rsh = RSH(
      ensureVariantSetting(tpl, [base]).rs,
      tpl as unknown as TplTag,
    );
    Object.entries(styles).forEach(([k, v]) => rsh.set(k, v));
    return tpl;
  };
  const text = (value: string, styles: Record<string, string> = {}) =>
    style(mkTplInlinedText(value, [base], "div"), styles);
  const box = (
    name: string,
    direction: "row" | "column",
    styles: Record<string, string>,
    ...children: TplNode[]
  ) => {
    const tpl = mkTplTagX("div", { name, baseVariant: base });
    style(tpl, {
      display: "flex",
      "flex-direction": direction,
      width: "stretch",
      "column-gap": "16px",
      "row-gap": "16px",
      ...styles,
    });
    children.forEach((child) => $$$(tpl).append(child));
    return tpl;
  };
  const pad = (v: string) => ({
    "padding-top": v,
    "padding-bottom": v,
    "padding-left": v,
    "padding-right": v,
  });
  const bg = (color: string) => ({
    background: `linear-gradient(${color}, ${color})`,
  });

  const open = tplMgr.createVariantGroup({
    component: page,
    name: "メニューを開く",
    optionsType: VariantOptionsType.standalone,
  });

  const button = text("☰", {
    "font-size": "28px",
    cursor: "pointer",
    color: "#ffffff",
    width: "max-content",
  });
  const onClick = new EventHandler({ interactions: [] });
  onClick.interactions = [
    mkInteraction(onClick, "updateVariant", "メニューを開閉", {
      vgroup: new VarRef({ variable: open.param.variable }),
      operation: codeLit(UpdateVariantOperations.Toggle),
    }),
  ];
  const buttonSetting = ensureVariantSetting(button, [base]);
  buttonSetting.attrs = { ...buttonSetting.attrs, onClick };

  const header = box(
    "ヘッダー（横並び）",
    "row",
    {
      "justify-content": "space-between",
      "align-items": "center",
      ...pad("16px"),
      ...bg("#1f2937"),
    },
    text("わたしのお店", {
      "font-size": "22px",
      color: "#ffffff",
      width: "max-content",
    }),
    button,
  );

  const menu = box(
    "メニュー（開くと表示）",
    "column",
    { ...pad("20px"), ...bg("#f3f4f6") },
    text("ホーム"),
    text("商品一覧"),
    text("お問い合わせ"),
  );
  setTplVisibility(menu, [base], TplVisibility.DisplayNone);
  setTplVisibility(
    menu,
    [ensure(open.variants[0], "variant")],
    TplVisibility.Visible,
  );

  const card = (title: string, body: string) =>
    box(
      title,
      "column",
      { ...pad("20px"), ...bg("#e0e7ff"), "row-gap": "8px" },
      text(title, { "font-size": "20px", "font-weight": "700" }),
      text(body),
    );

  [
    header,
    menu,
    box(
      "見出し",
      "column",
      { ...pad("32px"), "align-items": "center" },
      text("ようこそ！", {
        "font-size": "36px",
        "font-weight": "700",
        width: "max-content",
      }),
      text("右上の ☰ はプレビューで押すとメニューが開きます。", {
        "text-align": "center",
      }),
    ),
    box(
      "カード（横並び）",
      "row",
      pad("16px"),
      card("おすすめ", "横並びの箱の中に入れています。"),
      card("新着", "複製すると右に増えます。"),
      card("お知らせ", "間隔は箱の設定で変えます。"),
    ),
  ].forEach((section) => $$$(page.tplTree).append(section));

  const config = loadConfig();
  const con = await ensureDbConnection(config.databaseUri, "default");
  await con.transaction(async (em) => {
    const user = ensure(
      await new DbMgr(em, SUPER_USER).tryGetUserByEmail(EMAIL),
      `No user ${EMAIL}`,
    );
    const db = new DbMgr(em, normalActor(user.id));
    const { project } = await db.createProject({ name: NAME });
    const rev = await db.getLatestProjectRev(project.id);
    const bundle = new Bundler().bundle(site, "", await getLastBundleVersion());
    await db.saveProjectRev({
      projectId: project.id,
      data: JSON.stringify(bundle),
      revisionNum: rev.revision + 1,
    });
    console.log(`PROJECT_URL http://localhost:47831/projects/${project.id}`);
  });
  process.exit(0);
}

if (require.main === module) {
  spawn(main());
}
