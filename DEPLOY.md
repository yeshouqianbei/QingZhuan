# GitHub Pages 部署说明

在仓库 Settings → Pages 中选择 GitHub Actions。主分支推送后会自动构建，也可以在 Actions → Build and publish → Run workflow 手动运行。构建会在临时环境下载固定版本的运行库，校验归档后复制到 dist/vendor，生成的 static-site 可独立下载。发布目录为 dist，无需常驻服务器。

通过 HTTPS 打开发布地址。双击 index.html 的 file 模式下，浏览器可能拦截 Worker 和模块。推荐近期桌面版 Edge / Chrome。音视频引擎使用单线程，首次转换需从站点读取约 31 MiB 核心。为方便上传，已拆成两段，在浏览器内拼接。请保留 vendor 内全部文件。静态站本身不上传用户文件。站点使用固定背景图。

扩展转换限 256 MiB，浏览器内存不足时请缩短视频或拆分文件。容器内实际编码影响兼容性。PDF 提取文字不含 OCR。DOCX 输出支持可编辑文字或整页图片。DOCX 转 PDF 使用浏览器排版后添加文字检索层，复杂布局可能不同。DOC、PPTX、ODT、ODP 和 EPUB 仅按正文段落重新排版，不保留原格式，转 PDF 生成图片页。表格只读第一张工作表。无加密包、受保护电子书或完整办公套件功能。压缩包请仅使用可信文件。

第三方包版本、源码仓库、归档与校验信息在 vendor/NOTICE.txt。请保留随附许可文件，发布前检查各依赖的再分发要求，特别是媒体编解码器及其源代码。FFmpeg 构建项目 https://github.com/ffmpegwasm/ffmpeg.wasm ，7-Zip WASM 项目 https://github.com/use-strict/7z-wasm 。