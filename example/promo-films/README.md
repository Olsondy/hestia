# Hestia 宣传片工程

两支 30 秒宣传片的源码：企业版（1920×1080，工作台）和业主版（1080×1920，手机 H5，带口播）。用 Remotion 制作，画面全部来自本地运行的真实应用和 `pnpm demo:seed` 的虚构演示数据。设计依据、分镜与已知取舍见 [film/SPEC.md](film/SPEC.md)，业主版口播见 [film/voiceover-owner.md](film/voiceover-owner.md)。README 播放的压缩版成片上传为 GitHub 附件（见 #73），不提交进仓库。

## 目录

```text
capture/      Playwright 截图脚本：从运行中的应用录制界面状态与 3D 序列
film/         Remotion 工程
  src/        两支片子的镜头（enterprise/、owner/）、时间线与音频层
  make.py     出片：渲帧 → 扫描并补渲丢帧 → 同一套帧合成带 / 不带配乐两版
  tts.py      业主版口播（Fish Audio），生成后按实测时长写 src/owner/voTiming.ts
  beat.py     配乐节拍网格拟合（企业版切点按它卡拍）
  setup.sh    克隆后准备：依赖、字体、下载配乐
styleframes/  已确认的风格帧
```

截图素材（`film/public/tex/`，约 180 MB）、配乐 mp3 和成片不入库，按下文重新生成。

## 重新出片

1. 准备演示环境：按仓库根目录 README 的 Quick start 跑起应用并执行 `pnpm demo:seed --reset`。截图脚本从 `private-data/promo/demo/seed.json` 读取演示分享码。
2. 截图（在仓库根目录运行，需要本机 Chrome）。前两步先在应用里造出状态，后三步写入 `film/public/tex/`：
   ```sh
   node example/promo-films/capture/flow.mjs       # 演示客户打开分享、进入确认页
   node example/promo-films/capture/flow3.mjs      # 客户确认方案 A 并请企业联系；另存确认页截图
   cp example/promo-films/capture/shots/o-15-confirm-filled.png example/promo-films/film/public/tex/o/confirm.png
   node example/promo-films/capture/final.mjs e    # 企业版：今日待办、线索详情各状态、3D 拖动序列
   node example/promo-films/capture/owner2.mjs     # 业主版：三套方案的夜景 3D
   DPR=4 node example/promo-films/capture/tour.mjs # 业主版：开场转动、日景 / 夜景、入户 room tour
   ```
3. 出片（在 `film/` 下）：
   ```sh
   ./setup.sh
   python3 make.py Enterprise hestia-enterprise         # hestia-enterprise(.mp4|-nobgm.mp4)
   python3 make.py Owner hestia-owner                   # 无口播两版（钢琴）
   python3 make.py Owner hestia-owner --audio-only --vo # 口播两版（木吉他），沿用上一步的画面
   python3 make.py Owner hestia-owner --audio-only --guitar # 无口播、只有木吉他配乐
   ```
4. 口播重新生成：在仓库根目录的 `.tmp/fish-env.md`（已被 git 忽略）写入 Fish Audio API key，然后 `python3 tts.py a`。

macOS 12 上 Remotion 自带的 ffmpeg / ffprobe 无法启动，需要换成系统的 ffmpeg；整片渲染会随机丢帧，所以出片一律走 `make.py`。

## 素材与授权

- 配乐：Mixkit Stock Music Free License，可商用、免署名，但不允许单独再分发，所以只保存下载地址（见 `film/setup.sh`）。
- 音效：Freesound CC0，来源见 `film/public/audio/sfx/FREESOUND-CREDITS.md`。
- 口播：Fish Audio TTS 生成。
- 镜头与工具件：`src/fx/` 复制自 video-shotcraft，各镜头改编自它的镜头卡，Apache-2.0，见 [LICENSE-video-shotcraft.txt](LICENSE-video-shotcraft.txt)。
- 字体：仓耳渔阳体，授权见 `assets/fonts/tsanger-yuyang/NOTICE.txt`。
