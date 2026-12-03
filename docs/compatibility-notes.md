# Compatibility / 兼容性

## Models and composer

- The model editor supplements DSH’s **Models** page. When DSH provides native reasoning-level or input-type controls, use those controls rather than looking for a second editor. The plugin’s per-model default and Auto-adapt suggestions remain available on supported rows.
- Auto-adapt recommends settings; it does not certify endpoint support. A relay can expose a familiar model name with different wire values, input types or limits. Check the gateway’s documentation before saving. The [model reference](supported-models.md) describes the built-in matches.
- Some controls depend on the structure of the Models page or composer menu. After a DSH upgrade, a missing plugin control may indicate that the host UI changed; it does not mean the underlying model lost the capability.

## Speed tiers

The bolt is shown only when the host can apply a tier to a GPT model on an `openai-responses` route. This checks the local adapter, **not** whether the remote gateway accepts `fast` or `ultrafast`. If a gateway reports an invalid `service_tier`, cycle back to Off and retry. Off leaves the request unchanged; the plugin does not add a fallback tier. The selection applies to conversation calls, not background calls or other sessions.

## 中文摘要

- **模型配置：** DSH 已提供原生思考档位或输入类型控件时，不再显示重复编辑器。「自动适配」仅提供建议；同名模型在不同网关上可能接受不同的参数或限制。核对网关文档后再保存。
- **升级后缺少控件：** 插件部分控件依赖模型设置页或输入框菜单的结构。界面变化可能使控件暂时不可见，不代表模型不再支持该能力。
- **速度档位：** 闪电出现表示本地适配器具备写入能力，不代表远端接受这两个值。若网关拒绝 `service_tier`，切回关闭并重试。关闭时本插件不添加任何替代值；其他会话和后台调用不会沿用当前选择。
