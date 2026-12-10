# GFC 全球游戏技术备件库

不是游戏引擎、也不是收藏链接的网站。目标是把已有高水平项目的地形、天空、云、水、植被、特效、物理等能力拆成可组合零件。保留多种实现，并用实机截图、统一场景和性能条件评估差异。

第一版使用 Procedural Terrains 的成熟地形、水体和体积云，以及 Three.js 大气散射天空，提供可组合的环境实验场。运行 npm ci、npm test、npm run dev 即可打开。组件可独立关闭或更换变体；选择器只提供当前登记的 WebGL2 实现，WebGPU 组件仍需实际验证。

每日探头扫描公开 GitHub 项目、获取固定提交、归类源码并提取候选接口依赖；候选不等于已集成。技术评价优先，直接复用和独立实现分开记录。下一阶段增加跨项目同场景对比、实测性能、可回滚组件升级和更多引擎能力。不要把下载数量或候选数量当成果。

## 平面反射候选

使用 `createPlanarReflection({scene,width:8,height:8,resolution:512})`，返回 object 和 dispose。支持三档反射分辨率；仅 WebGL2，尚未人工审批。见 [零件卡](../intake/parts/reflection.planar.json)。
