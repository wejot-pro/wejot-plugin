# WeJot Agent Plugin

WeJot 面向 Codex、Claude Code 与 WorkBuddy/CodeBuddy 的公开插件分发仓库。

插件提供问卷研究设计、问卷与 AI 访谈创建和修改、逻辑与专用题型、答卷数据获取、数据清洗、统计分析和文本分析，以及问卷设置、红包、普通投放物料与资源搜索、样本任务配置等 Skills。样本任务配置覆盖目标人群标签匹配、题目甄别、配比、真实报价和 Web 工作台交接；所有业务操作通过 WeJot 远程 MCP 服务完成账号授权与执行。

## 仓库内容

```text
.agents/plugins/marketplace.json              Codex marketplace
plugins/wejot-agent/                          Codex 插件包
.claude-plugin/marketplace.json               Claude Code marketplace
claude-code/plugins/wejot-agent/              Claude Code 插件包
.codebuddy-plugin/marketplace.json            WorkBuddy marketplace
workbuddy/plugins/wejot-agent/                WorkBuddy 普通插件包
workbuddy/connectors/wejot/                   WorkBuddy Connector 提交包
```

## 连接方式

三宿主插件通过 Streamable HTTP 连接 WeJot MCP，并由宿主使用原生 OAuth 完成登录、授权和令牌刷新。当前仓库中的公开测试包指向 WeJot 测试环境；插件不携带用户令牌、API Key 或 Cookie。

## 安全

不要在 Issue、日志或提交中粘贴访问令牌、OAuth 授权码、用户数据或问卷制品。安全问题请参阅 [SECURITY.md](./SECURITY.md)。