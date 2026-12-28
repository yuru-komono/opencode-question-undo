# question-undo

> **⚠ 実際のセッションで使う前に読んでください。**
> - このツールはセッションへ**破壊的な変更**を加えます。サポートは提供しません
> - **既定で巻き戻るのはセッションのタイムラインだけです**。ファイル巻き戻しはオプトイン（既定 OFF）で、有効化すると質問後の作業が触ったファイルも境界時点へ戻ります
> - **stage の可逆性は次の送信までです。** staged のまま送信すると確定し、非表示になった末尾は復元できなくなります
> - **本番業務や実作業に関わるセッションで最初に使うことは避けてください。完全に信頼できるまで、使い捨てのダミーセッションで手順を繰り返してください。**

OpenCode（v2.4.1 で実測）で**間違えて答えた question に答え直す**ためのツールです。question の後だけに進んだ作業を取り消し、同じ question をう一度出させます。同じ 3 つのコマンドが三面（Desktop・Web UI・TUI）すべてで使えます。

## Why

OpenCode v2.4.1（2026-11-23 リリース）にも、question 回答用の undo はまだありません。上流の issue（[anomalyco/opencode#8689](https://github.com/anomalyco/opencode/issues/8689)）は 2026-11-24 時点で open のままです。question 回答の扱いについては、スレッド内で「別の issue に立てて後で扱うべきだ」という指摘があるだけで、その issue はまだ立っておらず、以前これを要望した #8589 と #12625 は活動停止による自動 close になっています。このツールは既存の revert（stage/commit）を question 境界で発動するだけを行い、その後の再実行や解除は各面の標準操作そのまま使えます。

想定している場面は、確認提示をまたいで実装まで進んだ後に「あの確認からやり直したい」となることです。実装で進んだ作業だけを捨て、質問を提示した step の本文と質問文はそのまま残せます。

**このツールがしないこと:**

- 質問の内容を変えること。再提示される question は文言・選択肢・multiple まで同一です。質問自体が不適当だった（選択肢が悪い、問い方が不適切）場合、このツールでは直せません
- 既定でファイルを巻き戻すこと。有効化しない限り、質問後の作業で編集・作成・削除されたファイルはそのまま残ります（ファイル巻き戻しはオプトインです。設計根拠と有効化の方法は「安全」節）

## 前提と要求

| 要求 | 内容 | 満たさないときの挙動 |
|---|---|---|
| OpenCode の版 | 検証済みは 2.3.2 / 2.4.0 / 2.4.1 です。検証済みの版は無言で実行、**検証済みの最新より新しい版・検証済みと同じ範囲にいる未検証の版・解析不能な版（接尾辞・dev ビルドなど）は警告して実行**、**検証済みの最小より古い版は拒否** | 三面は拒否文を出します。CLI は読み取り専用モードなら警告して実行し、`--allow-version-drift` で実行できます。警告はサーバーログにのみ出て、三面には出ません |
| ハーネスの規則 | `question` ツールを呼ぶ step に他のツール呼び出しを含めないこと（規則と経路別の表はこの節の下に置いてあります） | 既定境界は安全です。境界が question を含む message になる経路では、その step が本文・ツール結果までもろとも失われます |
| Git（ファイル巻き戻しを有効化するときだけ） | ① 対象セッションのプロジェクトが Git リポジトリである ② サーバープロセスが `git` CLI を解決できる ③ 設定でスナップショットが無効化されていない | stage 後に「復元できるものがない」ことを案内し、解除時にも stage 中に加えたファイル変更は戻らないことを伝えます |
| `opencode` CLI | サーバープロセスが `opencode` を解決できること。解決できない場合は環境変数 `QUESTION_UNDO_CLI` に実行ファイルのパスを設定します | stage・apply・cancel が実行できません |
| Node.js と Python | plugin の導入に Node.js、`tools/smoke.py` に Python 3 が必要です | インストールと CLI 実行ができません |

`package.json` の `engines: 2.4.1` は検証済み集合の最新（最後に実測した版）を記録したもので、受理範囲ではありません。OpenCode を更新した後は再検証し、実測できた版を検証済み集合へ加えてください。

### 規則: `question` を呼ぶ step に他のツール呼び出しを含めないこと

**このツールは、あなたのハーネス（システムプロンプト等）がこの規則を徹底していることを前提にしています。徹底されていない場合、下の表の経路では質問 step が中身ごと破壊されます。**

規則: assistant は `question` ツールを呼ぶ step に、他のツール呼び出しを含めません。質問の本文テキストは同じ step に置いて構いません。

隔離環境 2.6.7 での実測（回答は Web UI、stage・apply は CLI）では、回答済み question と同じ step に置いた**本文テキストは既定境界の巻き戻しで失われませんでした**（本文 30 字・32 字の混合 step で stage と apply の後も本文が残りました）。失われるのは、下の表のように**境界が question を含む message になるとき**で、そのときは本文も他のツール結果もまとめて消えます。

| 経路 | 境界が question を含む message になるときの結果 |
|---|---|
| 既定境界（回答済み question の直後） | 質問 step は境界に入りません（本文は残ります。2.6.7 で実測。他のツール結果の扱いは未実測） |
| CLI `--mode question` / `questionStep` 退避モード | **step 全体（本文・ツール結果込み）が消えます** |
| 質問 message を右クリックして「取り消す」 | メッセージ全体が消えます |
| 上流 #8689 で予定されている revert/fork | message 粒度で同じ損失が起きます |

他のツール呼び出しまで禁じる理由は、境界が question を含む message になる経路（上の表）で同じ step のツール結果もまとめて失われるためです。question と同じ step に置いた**作業**の扱いまでは実測していません（2.6.7 の混合 step に現れたのは本文テキストのみです）。

**ハーネスへ貼り付けられる規則文:**

> The assistant must not include other tool calls in the step that calls the `question` tool. Body text for the question may stay in the same step. Rationale: OpenCode's revert is message-granular, so when the boundary becomes a message containing the question, the whole step's output is lost.

## Install

1. このリポジトリを `git clone`（またはコピー）し、このフォルダで `npm install` を実行します（Node.js が必要。ビルド工程はありません）
2. グローバル設定 `~/.config/opencode/opencode.json(c)` の `plugins` へこのフォルダを追加します（`config/plugin-snippet.md` を参照）
3. `config/plugin-snippet.md` の手順どおりに反映と確認を行います（サーバー再起動または設定ファイルの保存で反映し、`opencode api get /api/command` に 3 コマンドが並ぶことを確認します）

`/undo-answer` は三面（Desktop の窓・ブラウザ面の Web UI・TUI）すべてで補完候補に出ます。版本門が警告する版（検証済みより新しい・集合内の未検証・解析不能。README 末尾の版本門参照）の実環境では、model 用の `question_undo_apply` ツールも自動登録されます（コマンド一覧には並びません。2.6.x 系列の GUI での再提示経路です）。

## 使い方（二段階フロー）

**答えを間違えたと気づいたら**: まず Esc で進行中の応答を止めてください（セッション実行中は stage できません）。そのうえで、できるだけ早く `/undo-answer` を実行することを勧めます。

1. セッションを開いた状態で、入力欄に `/undo-answer` と入力します。
   - 最新の回答済み question を特定し、**回答済み question の直後の作業 message を境界**として `revert/stage` します。以後の作業は非表示になり、質問を提示した step の本文と回答済み question カードは残ります。
   - 再提示用の指示文は plugin のサーバー側記録に保存されます。サーバーが直接送信するため、入力欄への注入ではなく、誤編集や消去で指示を失いません。
2. タイムラインを目視して判断します。
   - **`/undo-answer-apply`** — サーバーが保存済みの指示文を送信します。送信をもって stage が確定し、同じ question が一字一句そのまま再提示されます。
   - **`/undo-answer-cancel`** — stage を解除して記録を消し、タイムラインを復元します（**新規送信の前**に行ってください）。
   - OpenCode 2.6.x 系列の GUI では、送信が slash コマンドより先に stage を確定させるため、確定後のターンで `question_undo_apply` を呼ぶよう model に依頼します（ツールが指示文を返し、model が同じ question を再実行します。解除は TUI か CLI で行ってください）。
3. 取り消し対象を確認だけしたいときは、読み取り専用の CLI（下記の `--inspect`）を使ってください。

古い回答済みカードには触れないでください。タイムラインのメッセージを右クリックして「取り消す」のは**新たな revert（より早い境界）**を作る動作で、解除にはなりません。

### CLI（フォールバック・計測・疎通確認）

```
python tools/smoke.py --list                                       # list sessions
python tools/smoke.py --session <sid> --inspect                    # layout after the question and computed boundary (no changes)
python tools/smoke.py --session <sid> --mode work --print-prompt   # print the instruction (no changes)
python tools/smoke.py --session <sid>                              # stage at the default boundary (work mode: only the later work)
python tools/smoke.py --session <sid> --mode question              # stage at the v0.1.0 boundary (questionStep)
python tools/smoke.py --session <sid> --mode work --apply          # send the instruction (/undo-answer-apply equivalent)
python tools/smoke.py --session <sid> --clear                      # clear the stage
python tools/smoke.py --session <sid> --files                      # stage with file rollback enabled (files:true, opt-in)
```

- `--mode work`（既定）は v0.2.0 以降の挙動です。回答済み question の直後から取り消し、同じ question を再提示します
- `--mode question` は v0.1.0 の挙動です。回答済み question を含む step そのものから取り消し、直前の user メッセージを再送します
- `--apply` は plugin の記録を読まないため、指示文を履歴から再計算します（`--print-prompt` と同じ再導出機構です）
- `--files` はファイル巻き戻し（既定 OFF・オプトイン）を有効化する CLI フラグです。三面コマンドではセッションのプロジェクト直下の `undo-files.on` マーカーでも有効化でき、CLI は実行時のカレントディレクトリの `undo-files.on` を参照します。機構・前提・リスクは「安全」節に置いてあります
- 可逆計測（使い捨てセッション限定・必須フラグ付き）: `python tools/smoke.py --session <sid> --mode work --measure-boundary --disposable`。stage→境界確認→自動解除までを行い、削除はしません
- 送信挙動の計測（使い捨てセッション限定・隔離環境のみ）: `python tools/smoke.py --session <sid> --send-probe --disposable`。送信が staged を確定させるかどうかを測ります（版ごとの再検証儀式の回帰検査です）
- 不可逆の削除を伴う全自動再実行は、`--commit --reprompt` を明示したときだけ行います（境界以降を削除し、指示文または直前メッセージを再送します）。通常は使わないでください
- 三面コマンド側で既に stage しているセッションでは、CLI からの stage は拒否されます。CLI で stage した状態を三面で続けたい場合は `/undo-answer-apply` を使ってください（記録がなくても境界が一致すれば送信されます）

## 安全

- **既定で巻き戻るのはセッションのタイムラインだけです。ファイル巻き戻し（`files:true`）はオプトインで、既定は OFF です。** 有効化すると、上流が Git ベースの影リポジトリ（`global.data/snapshot/…`。あなたの git 履歴は汚しません）へ保存している各 step の開始時ツリーを使い、`files:true` の stage では**境界後の作業 step が触ったパスだけ**を、そのパスに最初に触れた step の時点へ戻します（境界後に作成されたファイルは削除され、無関係なパスは無傷です）。有効化の方法は、三面コマンドではセッションのプロジェクト直下の `undo-files.on` マーカー（存在のみ判定し、内容は読みません）または `src/undo-server.js` の `FILES_MODE` 定数、CLI では `--files` です（CLI でも実行時のカレントディレクトリの `undo-files.on` を参照します）。優先度は CLI フラグ ＞ マーカー ＞ 定数です。前提は上記「前提と要求」の Git の行どおりです。除外されるのは `.gitignore` 配下のパスと 2 MB を超える未追跡ファイルです。既定を OFF とする理由は三つあります — ① question 後に加えた手編集や別セッションの変更まで**黙って上書きする**（上流 #54026）② 非 git では上流が success を返しつつ何も戻さない（#38672）③ revert.files の保存と復元の意味が将来変わりうる（#15391）。有効化していてもプロジェクトが Git でないかスナップショット取得に失敗した場合は、stage 後に「復元できるものがない」ことを案内し、解除時にも stage 中に加えたファイル変更は戻らないことを伝えます。オプトインを使わずにファイルごと巻き戻したい場合は、OpenCode 標準の `/undo`（Git が必要）を使ってください
- 既定は **stage のみ（可逆）** です。履歴が削れる commit は CLI の明示フラグの裏側だけに置いてあります
- **stage の可逆性は「次の送信まで」です。** staged のまま新規メッセージを送ると stage が確定（commit 相当）され、非表示になった末尾は復元できなくなります。解除は送信前に `/undo-answer-cancel`（または `--clear`）を行ってください。OpenCode 2.6.x 系列の GUI（Desktop・Web UI）では、入力欄からの送信は本文でも slash コマンドでも**コマンド実行より先に stage を確定させます**（2.6.7 で実測）。この系列では解除を TUI か CLI（`--clear`）で行ってください。再提示は GUI でも `question_undo_apply` ツールで可能です（stage 確定後のターンで model が呼び、返った指示文どおり question を再実行します。2.6.7 で実測）
- 境界は message 単位で、**境界 message 自身も含みます**。既定境界は回答済み question の直後の作業 message なので、質問を提示した step は巻き込まれません
- 他の境界で staged の revert がある場合、および他の面が同時に stage した場合は、実行を拒否します。他人の stage を上書きも解除もしないためです（apply でも、記録の境界と実際の staged 境界が一致しない限り送信しません。2 回の読み取りによる狭めで、2.3.2 には compare-and-set がありません）
- 再提示の記録は 7 日で期限切れになります（再利用された session id への再生射を防ぎます）。削除済みセッションの記録は、storage に列挙 API がないため回収できません（受容済みの限界です）
- 未回答の question が表示中のセッションでは実行を拒否します。stage 範囲に未回答の質問が入ると質問ごとタイムラインから消え、後続の送信でそれが確定するためです（v2.3.2 で実測）
- セッション実行中は stage できません（コマンドは案内文付きで拒否し、CLI は HTTP 409 / `SessionBusy` として見えます）。**Esc で中断してから再実行してください。** 自動中断は行いません
- 対象は「そのセッションの時系列で最新の question 回答」だけです。fork/subagent の履歴コピーを跨いだ検索はしません

## 限界と前提

- **message 粒度**: 削除境界は assistant メッセージ単位で、境界以降の全 step が消えます。`question` を呼ぶ step に他のツール呼び出しを混ぜない運用にすると（上記「前提と要求」を参照）、境界が question を含む message になる経路での損失を防げます。同じ step に置いた本文テキストは既定境界では失われません（2.6.7 で実測）
- **再提示は model 依存です**: 指示文は question の文言・選択肢・multiple を一字一句運びますが、再実行するのは model 自身です。使い捨てセッションでの実測では、指示文送信後の再提示が payload の JSON と一致しました。2.6.7 の tool 経路（`question_undo_apply` の出力から再実行）でも payload digest の一致を実測しています
- **サーバー側 ctx の API 欠落**: 2.3.2/2.4.0/2.4.1 のサーバー plugin には `session.revert` と message 一覧の API がありません（2.4.1 では SDK の型定義で再確認済みです）。この 3 操作（一覧・stage・clear）だけが `opencode api` 経由のブリッジを通ります（`src/undo-server.js` の SWAP-POINT ブロック。上流が API を公開したら、そのブロックだけを差し替えるのが移行作業の全体です）
- **版本門が実測されている範囲**: 検証済み集合は 2.3.2 / 2.4.0 / 2.4.1 です。三面フルフローの実測は 2.3.2 までで、2.4.0 と 2.4.1 は稼働サーバーの疎通・CLI の境界計算・コマンド登録のレベルまでの再検証です（集合の規則を設ける前の経過）。以後は三面フルフローを実測できた版だけを検証済みへ加えます。判定の形と三面・CLI の挙動は上記「前提と要求」に置いてあります。ファイル巻き戻しが有効で、サーバーが最後に実測した版（2.4.1）と違う場合は、検証済み集合の古いメンバーでも、revert.files の保存と復元の意味が将来変わりうることを警告します（上流 #15391）
- **Windows のみ実測**: 三面フルフローは Windows 11 で OpenCode 2.3.2 の Desktop/Web/TUI 面を実測しました。2.4.0 と 2.4.1 の再検証は、稼働サーバー・CLI（一覧・inspect・境界計算）・コマンド登録までで、三面のリハーサルは行っていません。Linux・macOS は未検証です（CLI ブリッジは `shutil.which` で `opencode` を解決するため動く見込みですが、実測はありません）
- **検索窓**: 一覧は 200 件まで広げていますが、それを超える古い question は見つかりません。窓を溢れる場合は question が見つからない旨で安全側に拒否します。fork・branch 由来のセッションは messageID の形が変わるため、時系列で特定します
- **案内行は出しません**: stage 成功の案内は送りません（`session.synthetic` を `resume:false` で送ると、タイムラインにも `message.list` にも出ません。実測済み）。既定値で送ると model が案内行に反応して発話するためです。成否の判断材料は、staged の描画変化と拒否時のエラー文です
- **境界の後退手段**: 上流の更新で「回答済み question の直後」境界が使えなくなったら、`src/undo-server.js` の `BOUNDARY_MODE` を `"questionStep"` へ 1 行変更するだけで v0.1.0 の動作に戻せます。ただし questionStep は question を含む message を境界へ入れるため、その step の本文も範囲へ入ります（指示文フレームの 3 項は本文テキストを禁じていないので、退避ときは 3 項も厳しい形へ戻してください）
- **2.6.x 系列の GUI 面**（2.6.7 で実測）: GUI の入力欄からの送信（本文・slash どちらでも）は、コマンドの到達より先に staged revert を確定させ、境界以降を削除します。Desktop では slash コマンドがサーバーへ届かず、コマンドパレットにも本ツールの 3 コマンドは並びません（Web UI のパレットでも同じです）。Esc は staged の解除になりません。この系列の GUI に安全な解除経路はなく、解除は TUI か CLI で行ってください（TUI の 3 コマンドと CLI は 2.6.7 で full flow が成立）。stage 確定後の再提示は GUI でも可能です: 確定後の次のターンで model が `question_undo_apply` を呼び、返った指示文どおり question を再実行します（2.6.7 の Web UI で full flow を実測）。確定済みの stage に対して cancel を実行すると、検知できた場合は確定済みの旨と `/undo-answer-apply` が依然使えることを示す警告文が出ます（検知は記録の境界と履歴に基づく推定で、出ない場合は単に「staged の revert はありません」と表示されます）

## トラブルシューティング

- コマンドが出ない: `opencode api get /api/command` に 3 個が並ぶか確認します。並ばなければ設定の `plugins` とサーバー再起動を確認してください
- 「サーバープロセスから opencode CLI を解決できません」: サーバープロセスの PATH に `opencode` が無い状態です。`QUESTION_UNDO_CLI` に実行ファイルのフルパスを設定してください
- 「セッションが実行中」: Esc で中断してから `/undo-answer` を再実行してください
- 「他の境界で staged です」: 先に `/undo-answer-cancel`（または `--clear`）で解除してください
- 「staged 境界が 2 回の読み取りで変化しました」: 他の面が同時に stage しました。タイムラインを確認し、必要なら `/undo-answer-cancel` で解除してから再実行してください
- 「回答済み question の後に作業 message が無い」: 後続の作業がまだ始まっていません。question そのものからやり直すなら CLI の `--mode question` を使ってください
- 版本不一致の案内: 検証済みは 2.3.2 / 2.4.0 / 2.4.1 です。検証済みの最小より古いサーバーでは三面とも拒否文を出します（実行するには CLI の `--allow-version-drift`）。未検証の版（検証済みの最新より新しい版・検証済みと同じ範囲にいる未検証の版・解析不能な版）では警告だけ出して実行しますが、警告はサーバー／sidecar ログにのみ出て UI には出ません。更新後は `smoke.py --list` / `--inspect` で境界挙動を再確認してから再検証してください
- stage した直後なのに「staged の revert はありません」が出る: 2.6.x 系列の GUI で、入力欄からの送信が stage を確定させた可能性が高いです。検知できれば警告文が境界と「apply は依然使える」旨を伝えます（検知は推定で、出ない場合もあります）。question の再提示は、三面コマンドなら `/undo-answer-apply`、2.6.x 系列の GUI では model に `question_undo_apply` を頼む（CLI なら `--apply`）ことでできますが、確定で消えた末尾は戻りません

## 上流 #8689 が実装されたときの削除

上流で question 対応の revert/fork が実装されたら、設定の `plugins` の 1 行とこのリポジトリを削除するだけです。DB や設定への残留はありません（サーバー API のみ使用しています）。上記の規則は native revert の粒度改善にも効くため、ツールを撤去した後も独立して維持して構いません。

## 出典とライセンス

開発は素の OpenCode ではなく、作者の個人ハーネス（feature-dev ベース）で行いました。コード生成は Strata 上でローカル動作する Qwen 系モデル（Qwen3.8 Flash Next ベース、IQ3_S 量子化ビルド）が担い、流れは反復です — 作者が機能案を出し、AI がそれを検証して選択肢を作り、作者が選び、AI が実装し、監査用のサブエージェント AI と人間が二重に確認しました。本リポジトリに載る実測値は実機で人間が確認したものです。ライセンスは MIT（`LICENSE` 参照）です。

## メンテナンス体制

本プロジェクトはメンテナンスモードで運用しています。サポートは提供せず（本リポジトリの issue は無効）、修正は機会的に行われます。検証済みの版の一覧は、最後に実測したところで更新されない想定です。新しい OpenCode 版への追従は、三面で再検証して一覧へ加える誰か（あなたかもしれない）に委ねられています。fork・改良は歓迎します。コードを持って行って自分のものにして構いません。
