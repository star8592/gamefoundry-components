# GFC 全球游戏技术备件库

不是游戏引擎、也不是收藏链接的网站。目标是把已有高水平项目的地形、天空、云、水、植被、特效、物理等能力拆成可组合零件。保留多种实现，并用实机截图、统一场景和性能条件评估差异。

第一版使用 Procedural Terrains 的成熟地形、水体和体积云，以及 Three.js 大气散射天空，提供可组合的环境实验场。运行 npm ci、npm test、npm run dev 即可打开。组件可独立关闭或更换变体；选择器只提供当前登记的 WebGL2 实现，WebGPU 组件仍需实际验证。

每日探头扫描公开 GitHub 项目、获取固定提交、归类源码并提取候选接口依赖；候选不等于已集成。技术评价优先，直接复用和独立实现分开记录。下一阶段增加跨项目同场景对比、实测性能、可回滚组件升级和更多引擎能力。不要把下载数量或候选数量当成果。

## 海洋技术武器库新增

新增两个可独立组合的 WebGL2 低层模块：多波段 Gerstner 波谱（CPU/GPU 同参数采样）与世界坐标持久船尾流场（泡沫、尾迹、岸线湿润和位移）。可通过 gamefoundry-components/gerstner-wavefield 与 gamefoundry-components/wake-field 导入。它们尚未集成 Tidebound 正式场景；FFT/WebGPU 仍是后续高端后端路线。实测、截图、来源和限制见 docs/RESEARCH-20261208-OCEAN.md。

新增船体与海岸模块：gamefoundry-components/buoyancy-rig 提供多点静水浮力、货物偏载、升沉/横摇/纵摇；gamefoundry-components/shore-breaker 提供有限水深色散、浅水变形、破波、爬升与 swash GLSL。均为独立适配，尚未标记生产集成。详见 docs/RESEARCH-20261208-BUOYANCY-SURF.md 与 docs/TIDEBOUND-ADOPTION-MAP.md。
\n新增水下光学组件：gamefoundry-components/underwater-optics，提供分通道吸收、散射近似、焦散和水面穿越混合；完整水下后处理仍待研发。\n\n新增 WebGPU 2D FFT 内核：gamefoundry-components/webgpu-fft，提供 2D radix-2 正/逆变换；它已在 GTX1650 真硬件 WebGPU 上通过 128²–1024² 正逆变换验证，但只是海洋频谱后端的计算基础，不等于完整 FFT 海洋。\n\n新增 JONSWAP 频谱海洋实验：方向性风浪谱、时间演化、高度与水平位移三路 GPU 逆 FFT。仅为 WebGPU 实验室后端，不能直接替换 Tidebound 当前 WebGL2 海面。\n\n新增 WebGL2 MRT 频谱海洋适配器：两路 RGBA32F attachment 并行执行 FFT，256² 更新 20 次 draw；游戏物理采样使用同源 H0(k) 的 64² Web Worker 低通场，避免 GPU readback 阻塞。\n
Tidebound 低配设备采用 128² GPU 海面，高配采用 256²；两者使用同源 64² CPU height-only worker 物理采样，不做游戏帧内 GPU readback。
