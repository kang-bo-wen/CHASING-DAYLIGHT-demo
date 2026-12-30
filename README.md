# 逐昼 · Chasing Daylight

《逐昼》是一款音乐飞行游戏。从全球迁徙地图选站，跟着音乐操纵北极燕鸥穿过节拍、沿着滑翔线飞行，并在跳板区域冲刺。每站可用静态或分层动态旅行版画，留空时使用默认深色舞台。

## Windows 试玩版

[下载《逐昼 · 离乡》Windows x64 安装包 · 1.0.2](https://github.com/kang-bo-wen/CHASING-DAYLIGHT-demo/raw/refs/heads/main/downloads/Chasing-Daylight-Departure-1.0.2-x64.msi)

独立 Demo 使用汐的《离乡》。双击`downloads/Chasing-Daylight-Departure-1.0.2-x64.msi` 安装，桌面和开始菜单都会出现「逐昼 · 离乡」。打开后直接起飞，按 W / ↑ 上升，S / ↓ 俯冲，空格冲刺，Esc 暂停或继续，F11 切换全屏。可从 Windows「已安装的应用」卸载。运行需要 Windows x64、.NET Framework 4.6.2 或更新版本和 Microsoft Edge WebView2 运行时。

在编辑器里保存《离乡》后，运行 `python demo/windows/build.py` 重新生成安装包。构建使用 Python 3、Pillow 和 Windows 自带的 .NET Framework 编译器。首次构建会从 NuGet 下载并校验 WiX 与 WebView2 SDK，缓存到 `.demo-build/`。打包时原样复制完整关卡文件。试玩版保持谱面和换景时间，允许在谱面结束后继续飞行，原曲自然播放完毕才结算。网页版与本地地图单独维护。

## 本地运行

在项目根目录运行 `node game/serve.mjs`。本地创作使用的关卡包、原曲与航线索引不随 Git 分发。首次克隆后可在编辑器新建或导入关卡。

- [迁徙地图](http://127.0.0.1:8787/)可以按角色切换航线。航线为空时仍可浏览地球，关卡可以在编辑器里独立试飞。
- [关卡编辑器](http://127.0.0.1:8787/game/editor.html)集中管理音乐与范围、谱面、美术和站点。

点「新建」选择角色或创建新角色，再从角色曲库选歌或导入本地音频，划好范围即可排谱。随时按 Ctrl+S 保存完整关卡。要在地图上游玩，进入「站点」勾选「在迁徙地图显示」，点击地图设置位置并保存。刷新地图即可查看。

## 发布

GitHub Pages 展示《离乡》安装包的下载页。网页试玩包可另行生成。勾选站点的「纳入网页发布包」并保存后，运行 `python demo/departure/package.py --publish`，生成本地 `publish/` 与 `逐昼-Web.zip`。需要安装 `imageio-ffmpeg`。

## 项目资料

- [汐的美术要求](美术要求.md) · [动态美术工作流](动态美术.md)
- [排谱和交接说明](game/README.md)
- `characters/<角色>/music/` 存放该角色的原曲。保存关卡时自动收录所选音频，也可以直接放入音乐文件。重新打开「新建」即可更新曲库。
- `characters/<角色>/levels/` 中每个 .notedash 文件包含原音频、谱面、文字、图片、换画时间和站点设置。修改关卡名称后保存，文件名和地图站点名会一起更新。文件名中的系统禁用符号会替换为下划线。
- `game/world/stations.json` 是编辑器维护的地图索引。每个角色单独排序。不同角色的关卡可以同名。
- 地球模型使用 [Natural Earth](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/) 海岸轮廓和 [Three.js 示例底图](https://github.com/mrdoob/three.js/blob/dev/examples/textures/planets/earth_atmos_2048.jpg) 的地形与冰雪资料。
