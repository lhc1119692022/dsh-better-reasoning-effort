# 发布插件

## 一次性授权（npm 包维护者）

登录 [npm 包页面](https://www.npmjs.com/package/@lhc1119692022/dsh-better-reasoning-effort)，打开 **Settings → Trusted Publisher → GitHub Actions**。填写下表，仅允许直接发布（`npm publish`），保存并在 npm 官网完成身份验证。

| 字段 | 值 |
| --- | --- |
| Organization or user | `lhc1119692022` |
| Repository | `dsh-better-reasoning-effort` |
| Workflow filename | `publish.yml`（不带目录） |
| Environment | `npm-publish`（不能留空） |

GitHub 的 `npm-publish` 环境只允许 `v*` 标签及 `master` 分支部署。无需在仓库保存 npm Token，也不要关闭双重验证。详见 [npm 可信发布](https://docs.npmjs.com/trusted-publishers/)。

## 日常发布

1. 更新插件版本和锁文件，提交到 `master`，确认 CI 通过。
2. 推送指向该提交的 `vX.Y.Z` 标签，版本号必须与清单一致。
3. 在 [发布任务](https://github.com/lhc1119692022/dsh-better-reasoning-effort/actions/workflows/publish.yml) 查看结果。工作流会验证并打包一次，先创建 GitHub Release，再以 OIDC 身份向 npm 发布同一个安装包。已有版本只核对摘要，不覆盖或重复发布。

## 补发与验证

如果 GitHub Release 已成功但 npm 发布失败，修复授权后优先在原任务中选 **Re-run failed jobs**。若原标签使用旧工作流或构建产物已过期，打开上方发布任务，点击 **Run workflow**：

- 选择 `master`，在 `tag` 填入已有标签（例如 `v0.6.2`）。
- 如需复用已验证的 GitHub 附件，在 `existing_sha256` 填入与本地测试包核对过的 64 位 SHA-256，不带 `sha256:` 前缀。留空则从标签重新构建打包。
- 默认只验证，不会发布。确认无误后勾选 `publish` 再运行。两端摘要不一致时应停止并核查，不要重打已有标签。
