# Hestia 宣传片设计 spec（终检基准）

创作模式：video-shotcraft **共同创作**。以下内容均经用户逐阶段确认；分镜于 2026-11-13 放行制作。

## 1. 产品简报

| 项目 | 结论 |
|---|---|
| 项目定位 | Hestia：空间设计工作台。企业在工作台里为客户预置整体方案（硬装 + 软装 + 3D），用分享码发给客户；客户在手机 H5 上看 3D、比较方案、确认并约联系。 |
| 目标用户 | 企业版：家装/硬装材料企业的方案顾问与负责人。业主版：收到分享码的终端业主。 |
| 视频用途 | 演示版产品的宣传短片，各约 30 秒。企业版用于向企业介绍；业主版发短视频平台。 |
| 必须展示 | 企业版：今日待办、线索详情（3D/方案切换/客户与跟进/分享与绑定）、客户确认回流。业主版：3D 全层怎么转、入户进房间怎么看（room tour）、日夜景、三套方案、确认。 |
| 不上画面 | Agent 对话改设计、任意户型图 AI 识别、模型管理后台、预算报价（产品不做报价）。 |
| 时长/画幅/语言 | 企业版 1920×1080；业主版 1080×1920；各 900 帧（30fps，30 秒）；中文。 |
| 音乐/配音 | 无配音。BGM + 音效；每支交付带 BGM 与无 BGM 两版。 |
| 数据口径 | 只用 `pnpm demo:seed` 的虚构演示数据（演示家装企业、临水别墅、138 0013 8000 演示手机号），原样展示。 |
| 落款 | 两版都落在 Hestia 品牌，不放企业占位。 |

## 2. 需求到执行决策

| 已确认需求 | 依据 | Agent 执行 |
|---|---|---|
| 不把产品写死为“石材” | 用户：不同企业的硬装不一样 | 主张文案统一用“硬装”；截图里演示数据自带的材料名保留，不作为片子主张。 |
| 业主版标题 | 用户确认 | “你家的新样子，先看，再定。” |
| 企业版第 2 镜保留纯文字镜头 | 用户按建议 | 词槽轮换：硬装 / 软装 / 3D 方案 / 分享码 → “发给客户。” |
| 镜头映射按首选 | 用户确认 | 见第 4 节；读卡后的三处调整已在分镜里向用户说明并获放行。 |
| 真实页面 | 技能核心理念 1 | 全部界面与 3D 来自本地运行的真实应用截图；状态由真实操作产生。 |

## 3. 视觉方向与 tokens

- 企业版 ①「悬浮工作台」：浅色暖灰舞台，真实工作台窗口悬浮。业主版 ②「夜色样板间」：深色底，3D 夜景为主。
- styleframe：`../styleframes/sheet.png`（e1–e3、o1–o3），用户已确认。
- 字体：仓耳渔阳体 W01–W05（产品自身字体）。
- 浅色：背景 `#f2f1ee`、舞台 `#e8e5de`、表面 `#ffffff`、正文 `#161514`、次要 `#5f5b54`、强调 `#9a5b3f`。
- 深色：背景 `#121214` / `#0c0c0e`、表面 `#1c1c1f`、正文 `#f1f0ec`、次要 `#9d9a93`、强调 `#e0a184`。
- 动效性格：专业、克制；落位不夸张回弹。

## 4. 功能到镜头映射与分镜

卡名与 style-key 均经 `gallery/api/library.json` 校验；demo 路径相对技能目录 `~/.claude/skills/video-shotcraft/`。

### 企业版（`src/enterprise/`，切点锁在 BGM 拍点：122.02 BPM，14.752 帧/拍）

| # | 帧 | 功能 | 卡 · 变体 | demo TSX | 主动作 | 素材 | 字幕 |
|---|---|---|---|---|---|---|---|
| 1 | 0–177 | 今日待办 | crane-rise-reveal | demos/opening/crane-rise-reveal/CraneRiseReveal.tsx | 特写“请求联系”卡里的线索行，拉升到整页 | tex/e/today.png（4x） | 客户一确认，线索就到了。 |
| 2 | 177–339 | 整体方案 | pill-slot-cycle | demos/typography/pill-slot-cycle/PillSlotCycle.tsx | 句干不动，词槽轮换四个能力词，收束“发给客户。” | 纯文字 | 句子本身 |
| 3 | 339–590 | 线索详情 | cursor-flyover | demos/camera/cursor-flyover/CursorFlyover.tsx | 光标依次点 3D、方案 B、客户与跟进、分享与绑定，拉回全景 | tex/e/lead-*.png、tex/e/orbit/（真实 3D 拖动序列） | 方案、客户、跟进，都在一处。 |
| 4 | 590–752 | 客户确认回流 | speed-ramp-freeze · freeze-annotate | demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx | 跟进面板滚动中定格，圈出客户的请求联系备注 | tex/e/lead-customer.png | 批注：该回这通电话了 |
| 5 | 752–900 | 品牌收尾 | letterspace-materialize | demos/opening/letterspace-materialize/LetterspaceMaterialize.tsx | 字标同帧起笔同帧收笔，落成正式字标，副标升起 | 纯文字 | 硬装 · 软装 · 3D 方案 |

### 业主版（`src/owner/`，切点锁在 BGM 拍点：104.98 BPM，17.146 帧/拍）

| # | 帧 | 功能 | 卡 · 变体 | demo TSX | 主动作 | 素材 | 字幕 |
|---|---|---|---|---|---|---|---|
| 1 | 0–137 | 开场主张 | blur-slide | demos/typography/blur-slide/BlurSlide.tsx | 手指拖动转动日景 3D 全层；标题逐词从虚焦里浮出 | tex/o/orbit/（真实触摸拖动序列，6x） | 你家的新样子 / 先看，再定。 |
| 2 | 137–429 | 入户 room tour | 真实画面逐帧回放（点按语法取自 cursor-flyover） | demos/camera/cursor-flyover/CursorFlyover.tsx | 点房间标签 → 镜头靠近 → 点“入户查看”走进客厅 → 手指环视 → 滑动房间条换到老人房再环视 | tex/o/tour/（capture/tour.mjs 逐帧录制，4x，262 帧，下方面板收到最小） | 点一下房间，走进去看。/ 换个房间，再转一圈。 |
| 3 | 429–583 | 日景夜景 | theme-switch-moves · theme-sweep-toggle | demos/interaction/theme-switch-moves/ThemeSweepToggle.tsx | 点日夜开关，晨昏线扫过，同一页面就地入夜 | tex/o/day.png、night.png（同机位） | 白天，晚上，都看一眼。 |
| 4 | 583–737 | 三套方案 | picker-carousel-feature-cycle | demos/interaction/picker-carousel-feature-cycle/PickerCarouselFeatureCycle.tsx | 焦点框不动，方案 A/B/C 吸附，背后 3D 同步换 | tex/o/plate-night-A/B/C.png | 同一个家，三套方案。 |
| 5 | 737–900 | 确认并收尾 | ui-strip-away-outro | demos/outro/ui-strip-away-outro/UiStripAwayOutro.tsx | 点“确认方案 A”，界面层层退场，按钮到屏心，交给字标与分享码按钮 | tex/o/confirm.png 切层 | 输入企业给你的分享码 |

2026-11-13 用户看片后的修改：开场的 text-as-mask（字里透 3D）闪得太久、风格不喜欢，换成手指转动 3D 的真实画面加标题；业主版缺少“用户怎么看”的视角，新增 9.7 秒入户 room tour；为腾出时长，拿掉“白模到真实材质”和“约联系时间”两镜。

## 5. 已向用户说明的适配与风险

- 镜头库原生横屏；业主版各镜为竖屏重排，无竖屏参考样片。
- 业主版第 2 镜（room tour）不对应某一张镜头卡：画面是真实查看器的逐帧录制（页面时钟每帧步进 1/30 秒，相机缓动全部是产品自己的），片中只叠加了触点指示和一次缓推。房间卡片上的“这个房间没有铺石材”是演示数据的真实状态。
- 业主版第 5 镜“输入企业给你的分享码”按钮按产品文案绘制，不是截图；确认按钮接近满宽，迁移到屏心时不做原卡的 1.5 倍放大。
- 业主版第 4 镜用隐藏了界面叠加层的真实 3D 画面。
- 业主版第 1–3 镜的素材是在把页面下方面板拖到最小后录的（产品自带的面板三档之一），3D 占屏幕约九成；字幕改为顶部深色胶囊，不再用遮罩盖住下半屏。用户看片后指出下半屏是黑的，据此修改。
- 企业版第 5 镜：e/s/t/i/a 骨架字形来自 demo 字库，大写 H 为补画；收笔后过渡到仓耳渔阳体正式字标。
- 企业版第 3 镜：切换方案 B 时真实应用会把 3D 视角复位，片中如实呈现为一次交叉淡化。方案 C 的缩略图是空白：演示数据里这张效果图没有生成，属于真实页面状态。
- 企业版第 4 镜：解冻段向回滚 300px（原卡是继续前进），因为面板已滚到底，回滚才能让带图钉的备注留在收尾画面里。
- 业主版第 1–4 镜的 3D 素材取自“山景别墅”开放分享（未确认状态）；第 5 镜确认页取自“临水别墅”。两者都是同一份演示数据里的项目。
- 业主版第 4 镜选择器只写方案名，不写材料名。
- styleframe 里的“界面为演示数据”角注、“空间设计工作台”副句在成片中未使用。

## 5.1 出片方式

Remotion 整片渲染在本机会随机丢帧，所以由 `make.py` 出片：帧序列渲一次 → 逐帧扫描丢帧 → 单帧重渲修复直到扫描为零 → 用同一套帧分别合成带 BGM 与无 BGM 两个文件。

## 6. 声音

- BGM：Mixkit Stock Music Free License。企业版 `house-vibez.mp3`（技能自带曲库），节拍网格由 `beat.py` 拟合。业主版原用 `tonight-hiphop.mp3`，用户认为太跳脱，2026-11-26 换成柔和钢琴曲 “Piano Reflections”（Ahjay Stelino，https://assets.mixkit.co/music/22/22.mp3，`public/audio/bgm-owner-piano.mp3`）；口播版用木吉他 “Walking in the Park”（Diego Nava，https://assets.mixkit.co/music/529/529.mp3，`public/audio/bgm-owner-guitar.mp3`），用户对比钢琴 / 木吉他 / Lo-fi 与两个音色后选定。两首都不卡拍，切点沿用原网格。
- 业主版口播：用户 2026-11-26 要求加口播，脚本与生成方式见 `voiceover-owner.md`；Fish Audio TTS，音色 a；另出 `-vo`（口播 + 木吉他）/ `-vo-nobgm` 两版，原有无口播两版（钢琴）保留；用户要求补出 `-guitar`（只有木吉他、无口播）。无口播时配乐提高 4 dB（约 −16 LUFS），口播版配乐不变。
- SFX：Freesound CC0，共 9 条，来源见 `public/audio/sfx/audio-manifest.json` 与 `FREESOUND-CREDITS.md`；钉帧表 `E_SFX` / `O_SFX` 全部相对镜头起点。
