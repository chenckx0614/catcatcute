# 小团子 · 3D 桌面陪伴猫

纯前端 WebGL 3D 桌面陪伴与互动猫咪应用，采用 React Three Fiber 构建，搭配 iOS 27 Liquid Glass 悬浮玻璃界面与 MiSans 全局字体。

## 功能特性

- **双模式流畅切换**
  - **陪伴模式**：真实猫趴卧（母鸡蹲）打盹、偶发舒展伸懒腰与呼吸起伏，支持呼噜/细雨/暖炉环境白噪音与专注番茄钟（15 / 25 / 45 分钟）。
  - **交互模式**：支持 6 个解剖部位点击与抚摸反馈（头顶、下巴、耳朵、后背、肚皮、尾巴）、逗猫棒追逐潜行、喂食小鱼干，以及多种自然猫咪动作。
- **4 套独立 3D 猫咪模型**
  - **黏土手办猫**：3.7 万面 Loop 细分高精哑光黏土风，支持 5 套花色切换（奶油橘猫、奶牛团子、三花麻薯、雾蓝英短、焦糖暹罗）与实时微表情。
  - **软萌橘幼猫 / 蓬松蓝波斯 / 优雅重点暹罗**：3 套独立写实雕塑品种模型（2K 原生毛发贴图 + 38 骨骼仿生解算，支持真实趴卧、坐姿、舔爪洗脸、舒展伸懒腰与潜行）。
- **真实猫声与呼噜音频引擎**：基于 Web Audio API，支持抚摸呼噜渐变、自然变调猫叫、啃小鱼干音效及环境白噪音混音。
- **Apple HIG / Liquid Glass 界面规范**：自适应系统明暗主题（`prefers-color-scheme`）、玻璃磨砂通透度调节、`prefers-reduced-transparency` / `prefers-reduced-motion` 无障碍降级与移动端竖屏构图自适应。

## 快速开始

```bash
npm install
npm run dev
```

打开浏览器访问 `http://127.0.0.1:5173/`。

### 生产构建

```bash
npm run build
npm run preview
```

## 开源模型与素材致谢

- 卡通基础模型基于 **Omabuarts Studio** 的 *Toon Cat FREE*（[CC-BY-4.0](public/models/toon_cat_license.txt)），经本地 Loop 细分扩展。
- 写实猫咪雕塑模型（橘幼猫、蓝波斯、暹罗）及仿生猫科动作解算器源自 **maxliebscher/animaJS**（[MIT License](public/models/animajs_license.txt)）。
- 字体使用 **MiSans**（`misans` 本地切片包）。
