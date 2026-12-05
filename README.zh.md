# DSH Better Reasoning Effort

[English](README.md) · **简体中文**

在 DeepSeek Harness 的**模型**设置页为第三方模型配置默认思考强度，再用输入框模型菜单里的滑块调整当前对话。兼容的 GPT 网关还可以通过闪电按钮选择速度档位，**不会改变思考强度**。

## 安装

在 DSH 的**插件 → 添加插件**中输入包名：

```text
@lhc1119692022/dsh-better-reasoning-effort
```

需要固定版本时写成 `@lhc1119692022/dsh-better-reasoning-effort@0.5.5`。插件从 npm 官方源安装。

### 从源码构建

当前仓库为 [lhc1119692022/dsh-better-reasoning-effort](https://github.com/lhc1119692022/dsh-better-reasoning-effort)。使用 Node.js 24 和 npm 构建本地插件：

```sh
git clone https://github.com/lhc1119692022/dsh-better-reasoning-effort.git
cd dsh-better-reasoning-effort
npm ci
```

安装依赖时，`prepare` 脚本会自动构建插件。在你使用的 DSH 配置中，打开**插件 → 添加插件**，选择刚克隆的目录（使用绝对路径）。如果已经安装同包名插件，请先移除原条目，再添加本地版本。

## 配置模型

1. 在**模型**设置页编辑提供商，展开模型行，选择默认思考强度，并按端点实际支持情况设置档位和输入类型。如果 DSH 已提供对应控件，直接使用原生控件。
2. 点击**自动适配**可获得来自[模型参考表](docs/supported-models.md)等来源的建议。核对网关支持情况后，点击提供商卡片上的**保存**；点击**取消**则放弃编辑。
3. 在对话输入框打开模型菜单，用滑块调整本次对话的思考强度。最左侧的「未指定 · 跟随提供商」表示会话未指定档位，不等于关闭或最低档；向右才是模型支持的实际档位。提供商请求头在提供商卡片中编辑；即使界面掩码显示，值仍可能以明文保存。

## GPT 速度档位

对支持的 GPT `openai-responses` 路由，每次点击闪电都会切换到下一档，只影响本会话后续对话请求。

| 档位 | 闪电外观 | 插件添加到请求体的内容 |
| --- | --- | --- |
| 关闭（初始） | 灰色空心 | 不添加 `service_tier` 字段 |
| Fast | 蓝色实心 | `"service_tier": "fast"` |
| Ultra Fast | 紫色实心，带速度线 | `"service_tier": "ultrafast"` |

再点一次回到关闭。模型名旁的闪电同步显示当前启用的档位。这两个值需要网关支持，否则请求可能被拒绝；速度与费用由服务商决定。详见[兼容性说明](docs/compatibility-notes.md)。

## 开发与致谢

修改后运行 `npm run typecheck` 和 `npm test` 检查，再用 `npm run build` 重新构建本地插件。

采用 [MIT 许可证](LICENSE)，保留原项目版权 © 2026 HaoyueQin。输入框滑块改编自 [HanaAyane 的 dsh-reasoning-effort](https://github.com/HanaAyane/dsh-reasoning-effort)（MIT）；闪电图标来自 [Delthin 的 dsh-fast](https://github.com/Delthin/dsh-fast)。
