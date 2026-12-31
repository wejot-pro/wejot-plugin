# Changelog

## Unreleased

- **样本配置与资源入口适配（Codex 0.1.5 / Claude Code 0.1.1 / WorkBuddy 0.1.6 / Connector 1.0.4，2026-12-31）**：新增 `sample-task-configuration`，支持按明确问卷匹配真实人群标签、配置题目甄别与配比、获取工具返回的真实报价，并在用户确认后交接 Web 工作台；资源搜索改用返回的 `conversationUrl`、`editorUrl` 和 `fileId`，区分普通问卷、外链任务和登记导出文件。同步四个公开发布包；不包含内部研发资料或凭证。
- **测试环境插件内容同步（2026-12-28）**：同步三宿主最新业务 Skills 与模板，补充问卷创作生命周期、投放物料与资源搜索、问卷设置、红包、问卷重答、考试客观题规则评分及 HTML 结构校验等能力；三宿主继续使用 WeJot 测试环境 MCP 与宿主原生 OAuth。
- **公开测试环境入口 (WorkBuddy 0.1.5 / Codex 0.1.4)**：两端 MCP URL 指向 WeJot 公司测试环境；Codex 不预置产品 Sa-Token header，WorkBuddy 保持顶层 `mcpServers` 格式与 OAuth 引导声明。
- **Bundle submit (0.1.2)**：`validateSurveyArtifacts` 删除；新增 `prepareSubmitBundleUpload`；`submitSurveyArtifacts` 改为 bundle refs；staging 路径 `survey/{code}/mcp/staging/{sha256}.zip`；移除 `client_request_id`；prepare 结构化 `version_conflict`；新会话首次 submit 不再 require surveyId。
- 发布 Codex 与 WorkBuddy/CodeBuddy 插件包及 WorkBuddy Connector 提交包。
