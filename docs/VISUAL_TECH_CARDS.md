# 全球视觉技术卡库

机器可读入口：`intake/visual-tech-cards.json`。每张卡固定原始仓库和提交、具体代码路径、视觉类别、渲染后端、授权及适用项目。

晋级：source-verified → built → reproduced（原版实机图）→ adapted（独立组件与接口）→ integrated（游戏实际画面、性能、授权、回退验证）。仅 integrated 且具备适配器与证据可标 readyToUse。构建成功不代表艺术验收。

持续 intake 不覆盖此人工拆解库。X / GitHub / Codrops / 创意开发者作品用于发现；实际源码是技术和许可依据。禁止把第三方资产的代码许可证当成资产许可证。优先复现原作，后端不匹配时明确降级或独立实验，保留原作视觉对照。每次接入保存真实截图与 GPU 帧时间，不接受仅有技术加载日志。

## 技术吸收原则（2026-12-08）

研究不因缺少复用授权而跳过：公开技术展示、算法、数学、架构和可观察行为均进入候选研究。允许复用的代码及资产保留必要声明；不具备复用权限的，先提炼抽象需求、数学模型、输入输出契约和性能指标，再由独立实现路线产生原创代码与自制或获授权资产。不以机械改名、改写表达或删除署名代替独立实现。来源授权只影响交付路线，不影响技术发现和原理研究。研究记录、第三方原始实现与可发布自有组件分离。

每张卡提供 absorptionRoutes、researchBlockedByLicense、releaseRoute 和 implementationEvidence 字段。尚未决定交付路线的卡不得标记 readyToUse。

### Oak 植被组件（已完成独立实验适配）

`import {createProceduralTree,loadOakTextures} from 'gamefoundry-components/vegetation'`。使用共享材质贴图、指定米制高度、seed、LOD 距离。调用方负责贴图生命周期，组件负责自身几何与材质释放。原始 EZ-Tree 代码的 MIT 声明及纹理来源保存在 vendor/ez-tree。Bark001 贴图缩小到 512px。

RTX 5070 Ti 1280×720 独立实验：13 棵树，近景 71142 三角面 / 21 draw calls，远景 49168 / 27；浏览器无错误。已查看截图，树皮与枝叶可辨，远景树群稀疏；尚未取得森林实例化、帧时间、低端 GPU 或 Tidebound 实机集成验收，故仍为 adapted 而非 integrated。

### 批量森林实例化（实验适配）

`createForest({placements,seeds,distances,textures})`：三种随机树形共享三档 LOD 几何与材质，按相机距离更新实例矩阵。上游风动着色器未支持实例矩阵，本实验使用标准 PBR 材质，暂不提供批量风动。100 树 RTX 5070 Ti、1280×720 独立实验：近 13 draw calls / 442266 triangles，远 7 / 378202；浏览器无报错，近期帧间隔样本 p95 16.7ms。两张截图已检查：可辨树冠，但远景稀疏、地表简单，尚非合格游戏森林。证据 evidence/forest-oak/。不推断低端性能。

### 绘画材质与固定表面笔触（独立适配）

`import {createPainterly} from 'gamefoundry-components/painterly'`。调用 mesh(geometry,{color,brushwork,projectionScale}) 构造独立网格，setStyle('impasto'|'gouache'|'soft') 切换预设，setBrushwork() 控制附着表面的三维笔触，dispose() 释放内部资源。输入几何由调用方拥有，组件克隆后持有。上游源文件与许可保留在 vendor/painterly。

独立构建页面 painterly.html，三种预设浏览器测试无错误。场景 18 网格、15656 笔触、28 draw calls、32684 triangles；已查看三张截图，笔触可见，但场景简陋且厚涂和水粉差异有限，不能作为美术定版。未测 GPU 帧时间、游戏大场景及低端显卡。两张技术卡标记 adapted，未标 readyToUse。

### 八方向远景森林代理（独立实现）

`bakeTreeViews(renderer,tree,{views:8,size:256})` 对归一化独立树模型进行八方向颜色和 alpha 烘焙。`createImpostorForest({atlas,placements})` 按水平观察角选择对应纹理并使用 GPU 实例化；每棵仅两个三角面。调用方拥有 atlas；组件负责自身网格与材质。借鉴多视角 impostor 思想，未移植 Three.js World 的 WebGPU/TSL 深度法线算法。

RTX 5070 Ti、1280×720、1000棵：森林 2000 triangles / 8 draw calls，含地面 2002 / 9；两视角近期帧间隔样本 p95 16.7/16.8ms，浏览器无错误。截图已查看，可形成远景连续树冠，但地面单调、树种单一、固定光照，无视角混合、无近景切换、无山地或 Tidebound 集成验证。不可将此视为完整美术森林或八面体深度代理。证据 evidence/impostor-oak/。

并行候选卡合并仅追加不存在的 ID，保留当前分支较成熟的适配状态；候选来源的独立运行验证仍待完成。

### 扫描地貌与坡度混合岩壁材质

`src/scanned-terrain.js`：读取 Halcyon 已烘焙的 USGS 真实高程（1024×945），独立双线性采样、网格生成、坡度混合与三平面颜色/法线映射，使用 Poly Haven 纹理。提供独立地形采样与材质接口。材质适用于普通非实例化网格；并非 Halcyon 的完整 CDLOD 系统。原始高程及纹理出处记录于 src/assets/terrain/ORIGIN.md。

RTX 5070 Ti、1280×720：裸地形 73730 triangles / 2 draws，岩壁材质及900棵坡度筛选的代理树 75530 / 10；浏览器无错误。两张截图均已检查：山脊自然，但山地树群稀疏，边缘地貌、海水及整体光照仍属实验，尚非成品海岛。无同条件 GPU 帧时间或低端测试。地形与岩壁两卡 adapted；不宣称生产可用。

### 多波段海浪谱与世界坐标船尾流（独立适配）

本轮检查了 SeedOcean（115e0ba）、water-three-js（7d74d52）和 web-ocean-3d（9a165f2）三个固定提交及 MIT 许可，拆解其 Gerstner/FFT 后端、CPU/GPU 共享波场、世界坐标泡沫历史、Kelvin 发散臂和船体浮力。未将上游源码直接复制进组件。

- **gamefoundry-components/gerstner-wavefield**：4–24 波确定性海浪谱，CPU 返回高度、水平位移、解析法线、Jacobian 与破碎指标；GPU 通过 shaderChunk 使用同一组波参数。不是 FFT。
- **gamefoundry-components/wake-field**：384² RGBA8 双缓冲世界坐标场，支持 Kelvin 船尾臂、中央湍流、溅水、岸边湿润、场景中心滚动和海面位移采样。每次更新一次全屏 draw；调用方每帧把新的 texture 绑定回水面材质。
- 卡库 water.fft 由此前不准确的 built 降级为 source-verified：原始源码已核验，但 GFC 没有 FFT 适配器和运行证据，不能称为已构建。

RTX 5070 Ti 与 GTX 1650 4GB / Chrome / ANGLE Vulkan / 1280×720 双机独立组合测试：20 波；384² 场；240m 覆盖；0.625m/texel；158506 triangles、22 render calls、每帧 1 次 wake 更新 draw；浏览器帧间隔 p95 约 16.9–17.5ms，错误 0。中心滚动测试通过，海况切换及禁用路径通过。帧间隔不是 GPU 执行时间；未测低端 GPU、移动端、长时间内存压力或 Tidebound 集成。截图和 JSON 在 evidence/wake-field/。双机实验室结果不等于 Tidebound 原生 FPS；两张卡仅为 adapted，未标 readyToUse。

### 船体静水力与浅水破浪（独立适配）

- physics.hydrostatic-buoyancy-rig：多点静水浮力，默认8点，支持4–32点；质量/货物、偏心载荷、升沉、横摇、纵摇。CPU-only，主游戏仍负责推进、碰撞和水平运动。不是完整6DOF。
- water.shore-breaker：有限水深色散、群速度、shoaling、深度限制破波、runup 和 swash；提供 GPU GLSL 片段，调用方必须提供真实 bathymetry 与岸线距离。GPU 使用浅水近似，不声称与 CPU 精确一致。
- 研究来源固定在 SeedOcean 115e0ba0 与 web-ocean-3d 9a165f2f。仅独立实现，没有复制上游代码或素材。
- 单元测试通过后仍只标记 adapted；必须完成 RTX/GTX 实时画面和 Tidebound 游戏路径验收后才考虑 integrated。

### 水下光学与焦散

- water.underwater-optics：按 RGB 通道 Beer-Lambert 吸收、单次散射近似、世界坐标动态焦散和相机穿越水面的平滑混合；提供 WebGL2 GLSL chunk 与 clear/coastal/turbid 预设。
- 研究来源：web-ocean-3d 9a165f2f 与 SeedOcean 115e0ba0，均为 MIT；未复制上游代码或纹理。
- 当前是低成本水面/材质光学组件，不是完整水下后处理；尚无全场景衰减、真实 Snell 折射、阴影感知焦散或体积光束。保持 adapted，不标 integrated。

### WebGPU 2D FFT 计算内核

- water.fft-radix2-webgpu：独立 radix-2 DIT 2D 复数 FFT，显式 bit reversal，水平/垂直蝶形，双 storage buffer ping-pong，逆变换归一化。提供 GPUDevice API 与 CPU reference。
- 注意它不是 Stockham，也不是完整海洋频谱；还需要 JONSWAP/Phillips 谱演化、多级联、GPU 高度/位移输出。原 water.fft 仍保持 source-verified。
- WebGPU 必须通过真实硬件 adapter 验收；SwiftShader 不算 GPU 证据。WebGL2 Gerstner 保留为兼容回退。

### JONSWAP 频谱海洋

- water.spectral-jonswap-webgpu：方向性 JONSWAP 风浪谱、H0(k) 随时间演化、深水色散关系、海面高度与 X/Z 水平位移三个频域场、三路 GPU 逆 FFT。
- 输出留在 WebGPU storage buffer，WebGPU 顶点着色器直接采样高度；CPU readback 仅用于验收。
- Nyquist 奇位移分量归零，保持 Hermitian 对称，避免 IFFT 出现虚部残差。
- 目前是独立高端实验室路径；Tidebound 正式版仍使用 WebGL2 Gerstner。下一步必须研发 WebGL2 texture FFT 适配器，不能直接混绑 WebGPU buffer。


### WebGL2 JONSWAP MRT + worker physics bridge

- 两个 RGBA32F MRT attachment 同步计算 height / displacement X / displacement Z，256² 更新从 40 次 draw 降到 20 次。
- 游戏视觉海面保持 256² GPU texture，Three.js 顶点着色器直接采样。
- CPU 船体/环境采样使用相同 H0(k) 的 64² 低通频谱，在 Web Worker 内只执行 height-only IFFT；游戏帧循环不做 GPU readback。
- 64² 低通主要保留船体尺度主浪；高频细纹由 GPU 视觉场负责。QA 仍保留完整 GPU readback 和局部 patch readback。

- 设备分级：GTX 1650 等低配默认 128² GPU 海面，高配使用 256²；CPU 物理仍统一 64² 低通，避免硬件间物理口径分叉。
