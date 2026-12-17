# 逐昼 · 海上

《逐昼 · 海上》是一个可以直接在网页中游玩的音乐飞行 Demo，包含约三分钟的关卡内容。桌面端和触屏设备均可游玩。

## 本地预览

在项目根目录运行：

```powershell
node game/serve.mjs
```

打开 [http://127.0.0.1:8787/](http://127.0.0.1:8787/)。

## 发布到 GitHub Pages

仓库内的 `publish/` 文件夹是精简后的静态网页版本。推送到 `main` 分支后，GitHub Actions 会自动部署它。

首次使用时，在仓库设置中将 Pages 的发布来源设为 **GitHub Actions**。部署完成后，玩家可以直接打开 GitHub Pages 提供的链接。

更新试玩内容时，运行：

```powershell
python demo/sea/package.py
```

然后用生成的 `逐昼-海上-Web.zip` 替换 `publish/` 中的网页文件，并提交更改。

## 开发目录

- `game/` 包含通用播放器、编辑器、物理判定和渲染模块。
- `demo/sea/` 包含《海上》的美术演出、Demo 加载入口和打包脚本。
- `publish/` 只包含部署试玩网页所需的静态文件。
- `musiclist/` 和 `levels/` 是本地编辑用的资源目录。

当前 Demo 使用授权信息由项目维护者确认。

